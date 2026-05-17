import os
import shutil
import subprocess
import imageio_ffmpeg

def setup_ffmpeg():
    print("Iniciando setup de ffmpeg...")
    # Get the imageio-ffmpeg executable path
    try:
        ffmpeg_exe = imageio_ffmpeg.get_ffmpeg_exe()
        print(f"Encontrado executable de imageio-ffmpeg en: {ffmpeg_exe}")
        
        # Create a 'bin' directory in the backend folder
        backend_dir = os.path.dirname(os.path.abspath(__file__))
        bin_dir = os.path.join(backend_dir, "bin")
        if not os.path.exists(bin_dir):
            os.makedirs(bin_dir)
            print(f"Creado directorio: {bin_dir}")
            
        target_ffmpeg = os.path.join(bin_dir, "ffmpeg.exe")
        
        # Copy the executable if it doesn't exist
        if not os.path.exists(target_ffmpeg):
            print(f"Copiando {ffmpeg_exe} a {target_ffmpeg}")
            shutil.copy(ffmpeg_exe, target_ffmpeg)
            print("Copiado exitoso.")
        else:
            print("ffmpeg.exe ya existe en el directorio bin.")
            
        # Add bin_dir to PATH
        os.environ["PATH"] = bin_dir + os.pathsep + os.environ["PATH"]
        print("Directorio bin agregado al PATH del entorno.")
        
        # Test if ffmpeg is executable now
        result = subprocess.run(["ffmpeg", "-version"], capture_output=True, text=True)
        print("Resultado de 'ffmpeg -version':")
        print(result.stdout.split("\n")[0])
        return True
    except Exception as e:
        print(f"Error en setup de ffmpeg: {e}")
        return False

if __name__ == "__main__":
    setup_ffmpeg()
