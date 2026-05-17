import os
import subprocess
import json
from moviepy import VideoFileClip
import whisper
from google import genai
from dotenv import load_dotenv

load_dotenv()

class VideoProcessor:
    def __init__(self, output_dir="outputs"):
        self.output_dir = output_dir
        if not os.path.exists(output_dir):
            os.makedirs(output_dir)

    def get_job_dir(self, job_id):
        """Returns the specific directory for a job and ensures it exists"""
        job_dir = os.path.join(self.output_dir, job_id)
        if not os.path.exists(job_dir):
            os.makedirs(job_dir)
        return job_dir

    def download_youtube(self, url, job_id):
        """Downloads YouTube video using yt-dlp to the job directory"""
        job_dir = self.get_job_dir(job_id)
        output_path = os.path.join(job_dir, "original_video.mp4")
        
        # -f "bestvideo[ext=mp4]+bestaudio[ext=m4a]/mp4" ensures we get mp4 and standard formats
        command = f'yt-dlp -f "bestvideo[ext=mp4]+bestaudio[ext=m4a]/mp4" --no-playlist --merge-output-format mp4 "{url}" -o "{output_path}"'
        print(f"Executing: {command}")
        result = subprocess.run(command, shell=True, capture_output=True, text=True)
        
        if not os.path.exists(output_path):
            # Fallback to downloading whatever best format and converting
            print("Standard download failed or output path not found, trying best general format...")
            command_fallback = f'yt-dlp --no-playlist -f "best" "{url}" -o "{output_path}"'
            result = subprocess.run(command_fallback, shell=True, capture_output=True, text=True)
            
        if not os.path.exists(output_path):
            raise Exception(f"Failed to download video. yt-dlp output:\n{result.stderr or result.stdout}")
            
        return output_path

    def extract_audio(self, video_path, job_id):
        """Extracts audio from video to the job directory for transcription"""
        job_dir = self.get_job_dir(job_id)
        audio_path = os.path.join(job_dir, "audio.mp3")
        
        print(f"Extracting audio from {video_path} to {audio_path}")
        clip = VideoFileClip(video_path)
        clip.audio.write_audiofile(audio_path, logger=None)
        clip.close()
        return audio_path

    def transcribe(self, audio_path):
        """Transcribes audio using Whisper"""
        print(f"Transcribing audio using Whisper (base model): {audio_path}")
        # Load the base model (good balance between speed and quality)
        model = whisper.load_model("base")
        result = model.transcribe(audio_path)
        return result["text"], result["segments"]

    def analyze_viral_moments(self, transcript_segments):
        """Analyzes Whisper segments and identifies potential viral clips using Gemini 2.5 Flash"""
        print("Analyzing transcript with Gemini 2.5 Flash for viral clips...")
        # Format the segments for Gemini
        formatted_transcript = ""
        for seg in transcript_segments:
            start = seg.get("start", 0.0)
            end = seg.get("end", 0.0)
            text = seg.get("text", "")
            formatted_transcript += f"[{start:.2f} - {end:.2f}]: {text}\n"

        prompt = f"""
Eres un productor experto en contenido viral de YouTube Shorts, TikTok e Instagram Reels.
A continuación se muestra la transcripción de un video con marcas de tiempo (timestamps).
Analiza la transcripción y detecta los mejores momentos virales. Un momento viral es aquel que tiene un gancho fuerte en los primeros segundos, introduce una idea emocionante, cuenta una historia divertida, o contiene un gran consejo.
Cada momento viral debe durar idealmente entre 25 y 60 segundos. No excedas los 90 segundos.

Transcripción:
{formatted_transcript}

Responde estrictamente con un objeto JSON válido (sin markdown, sin bloques ```json, solo el texto JSON plano) que tenga la siguiente estructura exacta:
{{
  "clips": [
    {{
      "start_time": float,
      "end_time": float,
      "title": "Un título descriptivo y enganchador del clip en español",
      "explanation": "Breve explicación de por qué este clip es altamente enganchador y viral en español",
      "social_copy": {{
        "title": "Un título gancho ultra llamativo con emojis para la red social",
        "description": "Una descripción corta y persuasiva para el feed en español",
        "hashtags": ["hashtag1", "hashtag2", "hashtag3"]
      }}
    }}
  ]
}}

Identifica de 1 a 4 clips dependiendo de la duración y la calidad del contenido del video.
Asegúrate de que los tiempos 'start_time' y 'end_time' coincidan exactamente con marcas de tiempo lógicas de la transcripción para que las oraciones no queden cortadas a la mitad. Los tiempos de inicio y fin deben ser flotantes (segundos).
"""
        
        api_key = os.getenv("GOOGLE_API_KEY")
        if not api_key:
            raise Exception("GOOGLE_API_KEY environment variable is not set")
            
        client = genai.Client(api_key=api_key)
        
        try:
            response = client.models.generate_content(
                model="gemini-2.5-flash",
                contents=prompt,
                config={"response_mime_type": "application/json"}
            )
            print("Gemini response received.")
            data = json.loads(response.text)
            return data.get("clips", [])
        except Exception as e:
            print(f"Error analizando momentos virales con Gemini: {str(e)}")
            # Fallback dummy clip if Gemini fails
            return []

    def create_vertical_clip(self, video_path, start_time, end_time, output_path):
        """Cuts and crops a video segment to a 9:16 vertical video using MoviePy"""
        print(f"Creating vertical clip from {start_time}s to {end_time}s -> {output_path}")
        
        # Load the video and extract the subclip
        clip = VideoFileClip(video_path).subclipped(start_time, end_time)
        
        w, h = clip.size
        # For a 9:16 vertical ratio, the target width is height * 9 / 16
        target_w = int(h * 9 / 16)
        
        # Center the crop horizontally
        x_center = w / 2
        x1 = int(x_center - target_w / 2)
        x2 = int(x_center + target_w / 2)
        
        # Crop logic that works across different MoviePy versions
        cropped_clip = None
        try:
            # MoviePy 2.x standard
            cropped_clip = clip.cropped(x1=x1, y1=0, x2=x2, y2=h)
        except AttributeError:
            try:
                # MoviePy 1.x standard
                cropped_clip = clip.crop(x1=x1, y1=0, x2=x2, y2=h)
            except Exception:
                # Fallback using FX crop directly
                from moviepy.video.fx.crop import crop as fx_crop
                cropped_clip = fx_crop(clip, x1=x1, y1=0, x2=x2, y2=h)
                
        # Write the resulting video file
        # codec="libx264" and audio_codec="aac" ensure standard web/mobile support
        cropped_clip.write_videofile(
            output_path,
            codec="libx264",
            audio_codec="aac",
            temp_audiofile=output_path.replace(".mp4", "_temp_audio.m4a"),
            remove_temp=True,
            logger=None
        )
        
        # Close clips to release resources
        clip.close()
        cropped_clip.close()
        
        return output_path
