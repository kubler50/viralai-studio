# Usa una imagen oficial de Python ligera (versión 3.11)
FROM python:3.11-slim

# Evita que Python escriba archivos .pyc en el disco y asegura que los logs se muestren en tiempo real
ENV PYTHONDONTWRITEBYTECODE=1
ENV PYTHONUNBUFFERED=1

# Actualiza el gestor de paquetes e instala FFmpeg (Crucial para MoviePy y yt-dlp)
RUN apt-get update && apt-get install -y \
    ffmpeg \
    && rm -rf /var/lib/apt/lists/*

# Establece el directorio de trabajo en el contenedor
WORKDIR /app

# Copia primero los requerimientos para aprovechar el caché de Docker
COPY requirements.txt .

# Instala las dependencias de Python
RUN pip install --no-cache-dir -r requirements.txt

# Copia el resto del código fuente del backend
COPY . .

# Asegura que la carpeta de outputs exista
RUN mkdir -p outputs

# Expone el puerto que usa FastAPI
EXPOSE 8000

# Comando por defecto para iniciar el servidor de producción
CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000"]
