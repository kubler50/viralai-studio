import os
import sys
from dotenv import load_dotenv

# Ensure we import main first to set up the environment/PATH
import main
from processor import VideoProcessor

load_dotenv()

def run_test():
    print("Iniciando prueba completa...")
    
    # We will use a very short public youtube video (e.g. 30 seconds)
    url = "https://www.youtube.com/watch?v=jNQXAC9IVRw"
    job_id = "test_full_job"
    
    processor = VideoProcessor(output_dir="outputs")
    job_dir = processor.get_job_dir(job_id)
    
    # Step 1: Download
    print("\n--- PASO 1: Descargando video de YouTube ---")
    video_path = processor.download_youtube(url, job_id)
    print(f"Video descargado en: {video_path}")
    
    # Step 2: Extract audio
    print("\n--- PASO 2: Extrayendo audio ---")
    audio_path = processor.extract_audio(video_path, job_id)
    print(f"Audio extraído en: {audio_path}")
    
    # Step 3: Transcribe
    print("\n--- PASO 3: Transcribiendo con Whisper ---")
    transcript_text, segments = processor.transcribe(audio_path)
    print(f"Transcripción completada. Texto: {transcript_text[:100]}...")
    
    # Step 4: Analyze with Gemini
    print("\n--- PASO 4: Analizando momentos virales con Gemini ---")
    viral_clips = processor.analyze_viral_moments(segments)
    print(f"Clips detectados por Gemini: {len(viral_clips)} clips encontrados.")
    
    if not viral_clips:
        print("Usando fallback de los primeros 10 segundos...")
        viral_clips = [{
            "start_time": 0.0,
            "end_time": 10.0,
            "title": "Segmento de Introducción (Automático)"
        }]
        
    # Step 5: Crop vertical video
    print("\n--- PASO 5: Creando clip vertical ---")
    clip_path = os.path.join(job_dir, "clip_test.mp4")
    processor.create_vertical_clip(video_path, viral_clips[0]["start_time"], viral_clips[0]["end_time"], clip_path)
    print(f"Clip vertical creado en: {clip_path}")
    
    print("\n¡Prueba completada con éxito!")

if __name__ == "__main__":
    run_test()
