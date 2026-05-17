from fastapi import FastAPI, UploadFile, File, BackgroundTasks, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel
import uvicorn
import os
import uuid
from dotenv import load_dotenv

# Import processor
from processor import VideoProcessor

import shutil
import imageio_ffmpeg
from processor import VideoProcessor

load_dotenv()

def init_ffmpeg():
    """Ensures FFmpeg is available in the environment path for Whisper"""
    try:
        ffmpeg_exe = imageio_ffmpeg.get_ffmpeg_exe()
        backend_dir = os.path.dirname(os.path.abspath(__file__))
        bin_dir = os.path.join(backend_dir, "bin")
        if not os.path.exists(bin_dir):
            os.makedirs(bin_dir)
            
        target_ffmpeg = os.path.join(bin_dir, "ffmpeg.exe" if os.name == "nt" else "ffmpeg")
        
        if not os.path.exists(target_ffmpeg):
            print(f"Configuring local FFmpeg to: {target_ffmpeg}")
            shutil.copy(ffmpeg_exe, target_ffmpeg)
            
        # Add python environment's Scripts/bin folder to PATH for subprocesses (e.g. yt-dlp)
        import sys
        sys_bin_dir = os.path.dirname(sys.executable)
        if sys_bin_dir not in os.environ["PATH"]:
            os.environ["PATH"] = sys_bin_dir + os.pathsep + os.environ["PATH"]

        # Support global python installations on Windows where scripts are in a "Scripts" subfolder
        if os.name == "nt":
            global_scripts_dir = os.path.join(sys_bin_dir, "Scripts")
            if os.path.exists(global_scripts_dir) and global_scripts_dir not in os.environ["PATH"]:
                os.environ["PATH"] = global_scripts_dir + os.pathsep + os.environ["PATH"]

        if bin_dir not in os.environ["PATH"]:
            os.environ["PATH"] = bin_dir + os.pathsep + os.environ["PATH"]
        print("Local FFmpeg setup completed successfully.")
    except Exception as e:
        print(f"Warning: Failed to setup local FFmpeg: {e}")

# Run FFmpeg setup
init_ffmpeg()

app = FastAPI(title="ViralAI Studio API")

# Configure CORS for the frontend
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"], # In production, specify the frontend URL
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Ensure outputs directory exists
outputs_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), "outputs"))
if not os.path.exists(outputs_dir):
    os.makedirs(outputs_dir)

# Mount static files to serve the generated clips and logs
app.mount("/static", StaticFiles(directory=outputs_dir), name="static")

# In-memory store for background jobs
jobs = {}

class YouTubeRequest(BaseModel):
    url: str

def process_video_pipeline(job_id: str, url: str = None, file_path: str = None):
    """Background task running the entire video extraction, transcription, analysis, and crop pipeline"""
    processor = VideoProcessor(output_dir=outputs_dir)
    
    try:
        # Step 1: Download or locate the video
        if url:
            jobs[job_id]["status"] = "downloading"
            jobs[job_id]["progress"] = "Descargando video de YouTube..."
            video_path = processor.download_youtube(url, job_id)
        else:
            jobs[job_id]["status"] = "downloading"
            jobs[job_id]["progress"] = "Guardando video subido..."
            video_path = file_path
            
        # Step 2: Extract audio and transcribe
        jobs[job_id]["status"] = "transcribing"
        jobs[job_id]["progress"] = "Extrayendo audio y transcribiendo con Whisper..."
        
        audio_path = processor.extract_audio(video_path, job_id)
        transcript_text, segments = processor.transcribe(audio_path)
        
        # Step 3: Call Gemini to analyze viral moments
        jobs[job_id]["status"] = "analyzing"
        jobs[job_id]["progress"] = "Analizando transcripción con Gemini 2.5 Flash..."
        
        viral_clips_metadata = processor.analyze_viral_moments(segments)
        
        if not viral_clips_metadata:
            # Fallback to initial 30s crop if no clips are returned
            print("No clips generated or parsed, using fallback of first 30 seconds.")
            viral_clips_metadata = [{
                "start_time": 0.0,
                "end_time": 30.0,
                "title": "Segmento de Introducción (Automático)",
                "explanation": "No pudimos detectar momentos altamente virales automáticamente, así que tomamos la introducción.",
                "social_copy": {
                    "title": "¡Un fragmento muy interesante! 🎬",
                    "description": "Descubre de qué trata este increíble video.",
                    "hashtags": ["#viral", "#shorts", "#interesante"]
                }
            }]
            
        # Step 4: Crop segments to vertical clips
        jobs[job_id]["status"] = "cropping"
        
        final_clips = []
        job_dir = processor.get_job_dir(job_id)
        
        for idx, clip_meta in enumerate(viral_clips_metadata):
            jobs[job_id]["progress"] = f"Cortando y recortando clip {idx + 1} de {len(viral_clips_metadata)}..."
            
            start_t = float(clip_meta["start_time"])
            end_t = float(clip_meta["end_time"])
            
            clip_filename = f"clip_{idx}.mp4"
            clip_path = os.path.join(job_dir, clip_filename)
            
            # Render crop!
            processor.create_vertical_clip(video_path, start_t, end_t, clip_path)
            
            final_clips.append({
                "clip_id": idx,
                "title": clip_meta.get("title", f"Clip #{idx + 1}"),
                "explanation": clip_meta.get("explanation", ""),
                "start_time": start_t,
                "end_time": end_t,
                "social_copy": clip_meta.get("social_copy", {}),
                "video_url": f"http://localhost:8000/static/{job_id}/{clip_filename}"
            })
            
        # Complete!
        jobs[job_id]["status"] = "completed"
        jobs[job_id]["progress"] = "Procesamiento completado con éxito"
        jobs[job_id]["clips"] = final_clips
        
    except Exception as e:
        print(f"Error in job {job_id}: {str(e)}")
        import traceback
        traceback.print_exc()
        jobs[job_id]["status"] = "failed"
        jobs[job_id]["progress"] = "El proceso ha fallado"
        jobs[job_id]["error"] = str(e)


@app.get("/")
async def root():
    return {"message": "ViralAI Studio Backend is running", "outputs_path": outputs_dir}


@app.post("/api/process-youtube")
async def download_youtube(request: YouTubeRequest, background_tasks: BackgroundTasks):
    """Endpoint to process a YouTube video using a background task"""
    if not request.url:
        raise HTTPException(status_code=400, detail="YouTube URL is required")
        
    job_id = str(uuid.uuid4())
    jobs[job_id] = {
        "job_id": job_id,
        "status": "queued",
        "progress": "En cola...",
        "error": None,
        "clips": []
    }
    
    background_tasks.add_task(process_video_pipeline, job_id, url=request.url)
    return {"job_id": job_id, "status": "queued"}


@app.post("/api/process-upload")
async def process_video(background_tasks: BackgroundTasks, file: UploadFile = File(...)):
    """Endpoint to process an uploaded MP4 file using a background task"""
    if not file.filename.endswith(".mp4"):
        raise HTTPException(status_code=400, detail="Only MP4 video uploads are supported")
        
    job_id = str(uuid.uuid4())
    jobs[job_id] = {
        "job_id": job_id,
        "status": "queued",
        "progress": "En cola...",
        "error": None,
        "clips": []
    }
    
    # Save the file to job directory
    processor = VideoProcessor(output_dir=outputs_dir)
    job_dir = processor.get_job_dir(job_id)
    file_path = os.path.join(job_dir, "original_video.mp4")
    
    with open(file_path, "wb") as buffer:
        buffer.write(await file.read())
        
    background_tasks.add_task(process_video_pipeline, job_id, file_path=file_path)
    return {"job_id": job_id, "status": "queued"}


@app.get("/api/job/{job_id}")
async def get_job_status(job_id: str):
    """Retrieve current status of a background job"""
    if job_id not in jobs:
        raise HTTPException(status_code=404, detail="Job not found")
    return jobs[job_id]


if __name__ == "__main__":
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)
