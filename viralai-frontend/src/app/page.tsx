"use client";

import React, { useState, useEffect, useRef } from "react";

interface SocialCopy {
  title?: string;
  description?: string;
  hashtags?: string[];
}

interface Clip {
  clip_id: number;
  title: string;
  explanation: string;
  start_time: number;
  end_time: number;
  social_copy: SocialCopy;
  video_url: string;
}

interface JobResponse {
  job_id: string;
  status: string;
  progress: string;
  error: string | null;
  clips: Clip[];
}

export default function Home() {
  // Navigation / Input Tab
  const [activeTab, setActiveTab] = useState<"youtube" | "upload">("youtube");
  
  // Inputs
  const [youtubeUrl, setYoutubeUrl] = useState("");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Job state
  const [jobId, setJobId] = useState<string | null>(null);
  const [jobStatus, setJobStatus] = useState<string | null>(null);
  const [jobProgress, setJobProgress] = useState<string | null>(null);
  const [jobError, setJobError] = useState<string | null>(null);
  const [clips, setClips] = useState<Clip[]>([]);
  const [selectedClip, setSelectedClip] = useState<Clip | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);

  // Active social copy tab
  const [socialTab, setSocialTab] = useState<"title" | "description" | "hashtags">("title");
  const [copiedText, setCopiedText] = useState(false);

  // Drag and drop local state
  const [dragActive, setDragActive] = useState(false);

  // API base URL (usa la variable de entorno en producción, o localhost en desarrollo)
  const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

  // Job Polling
  useEffect(() => {
    let intervalId: NodeJS.Timeout;

    if (jobId && isProcessing) {
      const pollJobStatus = async () => {
        try {
          const res = await fetch(`${API_URL}/api/job/${jobId}`);
          if (!res.ok) {
            throw new Error("No se pudo obtener el estado del proceso.");
          }
          const data: JobResponse = await res.json();
          
          setJobStatus(data.status);
          setJobProgress(data.progress);
          setJobError(data.error);

          if (data.status === "completed") {
            setClips(data.clips);
            if (data.clips.length > 0) {
              setSelectedClip(data.clips[0]);
            }
            setIsProcessing(false);
            setJobId(null);
          } else if (data.status === "failed") {
            setIsProcessing(false);
            setJobId(null);
          }
        } catch (error: any) {
          console.error("Error polling job status:", error);
          setJobError(error.message || "Error al conectar con el servidor.");
          setIsProcessing(false);
          setJobId(null);
        }
      };

      // Poll immediately and then every 2.5 seconds
      pollJobStatus();
      intervalId = setInterval(pollJobStatus, 2500);
    }

    return () => {
      if (intervalId) clearInterval(intervalId);
    };
  }, [jobId, isProcessing]);

  // YouTube Submission
  const handleSubmitYoutube = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!youtubeUrl.trim()) return;

    setIsProcessing(true);
    setJobError(null);
    setJobStatus("queued");
    setJobProgress("Enviando enlace de YouTube...");
    setClips([]);
    setSelectedClip(null);

    try {
      const res = await fetch(`${API_URL}/api/process-youtube`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: youtubeUrl }),
      });

      if (!res.ok) {
        const errorData = await res.json();
        throw new Error(errorData.detail || "Error al iniciar el procesamiento.");
      }

      const data = await res.json();
      setJobId(data.job_id);
    } catch (error: any) {
      setJobError(error.message || "No se pudo conectar con el servidor.");
      setIsProcessing(false);
    }
  };

  // Local File Upload Submission
  const handleSubmitUpload = async () => {
    if (!selectedFile) return;

    setIsProcessing(true);
    setJobError(null);
    setJobStatus("queued");
    setJobProgress("Subiendo archivo de video...");
    setClips([]);
    setSelectedClip(null);

    const formData = new FormData();
    formData.append("file", selectedFile);

    try {
      const res = await fetch(`${API_URL}/api/process-upload`, {
        method: "POST",
        body: formData,
      });

      if (!res.ok) {
        const errorData = await res.json();
        throw new Error(errorData.detail || "Error al iniciar el procesamiento.");
      }

      const data = await res.json();
      setJobId(data.job_id);
    } catch (error: any) {
      setJobError(error.message || "No se pudo subir el archivo.");
      setIsProcessing(false);
    }
  };

  // Drag & Drop event handlers
  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "dragenter" || e.type === "dragover") {
      setDragActive(true);
    } else if (e.type === "dragleave") {
      setDragActive(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);

    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      const file = e.dataTransfer.files[0];
      if (file.type === "video/mp4") {
        setSelectedFile(file);
      } else {
        alert("Por favor, sube solo archivos en formato MP4.");
      }
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      setSelectedFile(e.target.files[0]);
    }
  };

  // Copy to clipboard helper
  const handleCopyText = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedText(true);
    setTimeout(() => setCopiedText(false), 2000);
  };

  // Format hashtags array to string
  const formatHashtags = (tags?: string[]) => {
    if (!tags) return "";
    return tags.map(tag => tag.startsWith("#") ? tag : `#${tag}`).join(" ");
  };

  // Get active copy value
  const getActiveCopyValue = () => {
    if (!selectedClip) return "";
    const copy = selectedClip.social_copy;
    if (socialTab === "title") return copy.title || "";
    if (socialTab === "description") return copy.description || "";
    if (socialTab === "hashtags") return formatHashtags(copy.hashtags);
    return "";
  };

  // Download helper for cross-origin URLs
  const handleDownload = async (url: string, filename: string) => {
    try {
      const response = await fetch(url);
      if (!response.ok) throw new Error("Network response was not ok");
      const blob = await response.blob();
      const blobUrl = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = blobUrl;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(blobUrl);
    } catch (error) {
      console.error("Error downloading video:", error);
      window.open(url, "_blank");
    }
  };

  return (
    <div className="min-h-screen bg-[#060609] text-zinc-100 flex flex-col font-sans selection:bg-violet-500/30 selection:text-violet-200">
      
      {/* Background neon glows */}
      <div className="absolute top-0 left-1/4 w-[40rem] h-[40rem] rounded-full bg-violet-600/10 blur-[150px] -z-10 pointer-events-none" />
      <div className="absolute bottom-0 right-1/4 w-[35rem] h-[35rem] rounded-full bg-emerald-600/5 blur-[150px] -z-10 pointer-events-none" />

      {/* Navigation Header */}
      <header className="border-b border-white/[0.06] backdrop-blur-md bg-[#060609]/70 sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-6 h-18 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-violet-600 to-indigo-600 flex items-center justify-center shadow-lg shadow-violet-500/20">
              <svg className="w-6 h-6 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
              </svg>
            </div>
            <div>
              <h1 className="text-xl font-bold bg-gradient-to-r from-white via-zinc-200 to-violet-400 bg-clip-text text-transparent">
                ViralAI Studio
              </h1>
              <p className="text-[10px] text-zinc-500 font-medium tracking-widest uppercase">
                AI Video Cutter
              </p>
            </div>
          </div>
          
          <div className="flex items-center gap-4">
            <span className="flex h-2 w-2 relative">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
            </span>
            <span className="text-xs font-semibold text-zinc-400 bg-white/[0.04] border border-white/[0.08] px-3 py-1.5 rounded-full">
              Gemini 2.5 Flash Active
            </span>
          </div>
        </div>
      </header>

      {/* Main Container */}
      <main className="max-w-7xl w-full mx-auto px-6 py-12 flex-1 flex flex-col justify-center">
        
        {/* Step 1: Input forms (Show only when not processing and no clips generated) */}
        {!isProcessing && clips.length === 0 && (
          <div className="max-w-3xl w-full mx-auto text-center space-y-10 my-8">
            <div className="space-y-4">
              <h2 className="text-4xl md:text-5xl font-extrabold tracking-tight text-white">
                Transforma videos largos en <br/>
                <span className="bg-gradient-to-r from-violet-400 via-fuchsia-400 to-emerald-400 bg-clip-text text-transparent">
                  momentos altamente virales
                </span>
              </h2>
              <p className="text-zinc-400 text-lg max-w-xl mx-auto">
                Pega un enlace de YouTube o sube tu archivo MP4. Nuestra IA buscará los mejores ganchos, recortará a 9:16 y redactará tus publicaciones.
              </p>
            </div>

            {/* Tab Selectors */}
            <div className="flex justify-center">
              <div className="bg-white/[0.03] border border-white/[0.08] p-1.5 rounded-2xl flex gap-1 shadow-inner">
                <button
                  onClick={() => setActiveTab("youtube")}
                  className={`px-6 py-2.5 rounded-xl text-sm font-semibold transition-all duration-300 flex items-center gap-2 ${
                    activeTab === "youtube"
                      ? "bg-violet-600 text-white shadow-lg shadow-violet-500/25"
                      : "text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  <svg className="w-4 h-4" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M23.498 6.163a3.003 3.003 0 0 0-2.11-2.11C19.517 3.545 12 3.545 12 3.545s-7.517 0-9.388.508a3.003 3.003 0 0 0-2.11 2.11C0 8.033 0 12 0 12s0 3.967.502 5.837a3.003 3.003 0 0 0 2.11 2.11c1.871.508 9.388.508 9.388.508s7.517 0 9.388-.508a3.003 3.003 0 0 0 2.11-2.11C24 15.967 24 12 24 12s0-3.967-.502-5.837zM9.545 15.568V8.432L15.818 12l-6.273 3.568z"/>
                  </svg>
                  YouTube Link
                </button>
                <button
                  onClick={() => setActiveTab("upload")}
                  className={`px-6 py-2.5 rounded-xl text-sm font-semibold transition-all duration-300 flex items-center gap-2 ${
                    activeTab === "upload"
                      ? "bg-violet-600 text-white shadow-lg shadow-violet-500/25"
                      : "text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" />
                  </svg>
                  Subir MP4 Local
                </button>
              </div>
            </div>

            {/* Forms card container */}
            <div className="backdrop-blur-md bg-white/[0.02] border border-white/[0.06] p-8 rounded-3xl shadow-2xl relative">
              <div className="absolute inset-0 bg-gradient-to-tr from-violet-500/5 to-transparent rounded-3xl pointer-events-none" />
              
              {activeTab === "youtube" ? (
                <form onSubmit={handleSubmitYoutube} className="space-y-6 relative">
                  <div className="flex flex-col gap-2 text-left">
                    <label className="text-sm font-semibold text-zinc-300 px-1">Enlace del Video</label>
                    <div className="relative group">
                      <input
                        type="url"
                        placeholder="https://www.youtube.com/watch?v=..."
                        value={youtubeUrl}
                        onChange={(e) => setYoutubeUrl(e.target.value)}
                        required
                        className="w-full bg-[#09090e] border border-white/[0.1] rounded-2xl px-5 py-4 pl-12 text-zinc-100 placeholder-zinc-500 focus:outline-none focus:ring-2 focus:ring-violet-500 focus:border-transparent transition-all duration-300"
                      />
                      <svg className="w-5 h-5 text-zinc-500 absolute left-4 top-1/2 -translate-y-1/2 group-focus-within:text-violet-400 transition-colors" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
                      </svg>
                    </div>
                  </div>
                  <button
                    type="submit"
                    className="w-full bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-500 hover:to-indigo-500 text-white font-bold py-4 px-6 rounded-2xl shadow-xl shadow-violet-600/20 hover:shadow-violet-600/30 transition-all duration-300 transform hover:-translate-y-0.5 active:translate-y-0 flex items-center justify-center gap-2 text-base cursor-pointer"
                  >
                    Crear Cortos con IA
                    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
                    </svg>
                  </button>
                </form>
              ) : (
                <div className="space-y-6 relative text-left">
                  <div className="flex flex-col gap-2">
                    <label className="text-sm font-semibold text-zinc-300 px-1">Subir Archivo de Video</label>
                    
                    {/* Drag and Drop Zone */}
                    <div
                      onDragEnter={handleDrag}
                      onDragOver={handleDrag}
                      onDragLeave={handleDrag}
                      onDrop={handleDrop}
                      onClick={() => fileInputRef.current?.click()}
                      className={`border-2 border-dashed rounded-2xl p-10 text-center cursor-pointer transition-all duration-300 ${
                        dragActive 
                          ? "border-violet-500 bg-violet-500/5" 
                          : selectedFile
                            ? "border-emerald-500/50 bg-emerald-500/5"
                            : "border-white/[0.1] hover:border-white/[0.2] hover:bg-white/[0.01]"
                      }`}
                    >
                      <input
                        type="file"
                        ref={fileInputRef}
                        onChange={handleFileChange}
                        accept="video/mp4"
                        className="hidden"
                      />
                      
                      {selectedFile ? (
                        <div className="space-y-3">
                          <div className="w-14 h-14 rounded-full bg-emerald-500/10 flex items-center justify-center mx-auto text-emerald-400">
                            <svg className="w-8 h-8" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                            </svg>
                          </div>
                          <div>
                            <p className="text-sm font-semibold text-zinc-200">{selectedFile.name}</p>
                            <p className="text-xs text-zinc-500">{(selectedFile.size / (1024 * 1024)).toFixed(2)} MB • MP4</p>
                          </div>
                          <span className="inline-block text-xs font-semibold text-violet-400 hover:text-violet-300 underline">
                            Cambiar archivo
                          </span>
                        </div>
                      ) : (
                        <div className="space-y-3">
                          <div className="w-14 h-14 rounded-full bg-white/[0.03] border border-white/[0.08] flex items-center justify-center mx-auto text-zinc-400">
                            <svg className="w-7 h-7" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
                            </svg>
                          </div>
                          <div>
                            <p className="text-sm font-semibold text-zinc-200">Arrastra tu video aquí o haz clic para explorar</p>
                            <p className="text-xs text-zinc-500 mt-1">Soporta formato MP4 de hasta 100MB</p>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                  
                  <button
                    onClick={handleSubmitUpload}
                    disabled={!selectedFile}
                    className={`w-full font-bold py-4 px-6 rounded-2xl shadow-xl transition-all duration-300 transform flex items-center justify-center gap-2 text-base ${
                      selectedFile
                        ? "bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-500 hover:to-indigo-500 text-white hover:shadow-violet-600/30 hover:-translate-y-0.5 active:translate-y-0 cursor-pointer"
                        : "bg-zinc-800 text-zinc-500 cursor-not-allowed shadow-none"
                    }`}
                  >
                    Crear Cortos con IA
                    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
                    </svg>
                  </button>
                </div>
              )}
            </div>

            {/* Features highlight */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-4 text-left">
              <div className="p-5 rounded-2xl bg-white/[0.01] border border-white/[0.04] space-y-2">
                <div className="w-8 h-8 rounded-lg bg-violet-500/10 flex items-center justify-center text-violet-400">
                  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                  </svg>
                </div>
                <h4 className="font-semibold text-zinc-200 text-sm">Detección Inteligente</h4>
                <p className="text-xs text-zinc-500 leading-relaxed">
                  Gemini analiza el contexto del diálogo y detecta los picos de atención o historias más intrigantes.
                </p>
              </div>
              <div className="p-5 rounded-2xl bg-white/[0.01] border border-white/[0.04] space-y-2">
                <div className="w-8 h-8 rounded-lg bg-fuchsia-500/10 flex items-center justify-center text-fuchsia-400">
                  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 5a1 1 0 011-1h14a1 1 0 011 1v2a1 1 0 01-1 1H5a1 1 0 01-1-1V5zM4 13a1 1 0 011-1h6a1 1 0 011 1v6a1 1 0 01-1 1H5a1 1 0 01-1-1v-6zM16 13a1 1 0 011-1h2a1 1 0 011 1v6a1 1 0 01-1 1h-2a1 1 0 01-1-1v-6z" />
                  </svg>
                </div>
                <h4 className="font-semibold text-zinc-200 text-sm">Auto-recorte Vertical</h4>
                <p className="text-xs text-zinc-500 leading-relaxed">
                  Conversión inteligente al formato 9:16 vertical ideal para reproducir en dispositivos móviles.
                </p>
              </div>
              <div className="p-5 rounded-2xl bg-white/[0.01] border border-white/[0.04] space-y-2">
                <div className="w-8 h-8 rounded-lg bg-emerald-500/10 flex items-center justify-center text-emerald-400">
                  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
                  </svg>
                </div>
                <h4 className="font-semibold text-zinc-200 text-sm">Social Copywriting</h4>
                <p className="text-xs text-zinc-500 leading-relaxed">
                  Generación de descripciones personalizadas, hashtags virales y ganchos optimizados para aumentar vistas.
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Step 2: Loader & Processing Details */}
        {isProcessing && (
          <div className="max-w-xl w-full mx-auto backdrop-blur-md bg-white/[0.02] border border-white/[0.06] p-10 rounded-3xl shadow-2xl text-center space-y-8 my-8 relative">
            <div className="absolute inset-0 bg-gradient-to-tr from-violet-500/5 to-transparent rounded-3xl pointer-events-none" />
            
            {/* Spinning Loader Graphics */}
            <div className="relative w-24 h-24 mx-auto">
              <div className="absolute inset-0 rounded-full border-4 border-violet-500/10" />
              <div className="absolute inset-0 rounded-full border-4 border-t-violet-500 border-r-indigo-500 animate-spin" />
              <div className="absolute inset-4 rounded-full bg-[#060609] flex items-center justify-center">
                <svg className="w-8 h-8 text-violet-400 animate-pulse" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19.428 15.428a2 2 0 00-1.022-.547l-2.387-.477a6 6 0 00-3.86.517l-.318.158a6 6 0 01-3.86.517L6.05 15.21a2 2 0 00-1.806.547M8 4h8l-1 1v5.172a2 2 0 00.586 1.414l5 5c1.26 1.26.367 3.414-1.415 3.414H4.828c-1.782 0-2.674-2.154-1.414-3.414l5-5A2 2 0 009 9.172V5L8 4z" />
                </svg>
              </div>
            </div>

            <div className="space-y-3">
              <h3 className="text-xl font-bold text-white">Procesando tu Video</h3>
              <p className="text-zinc-400 text-sm max-w-sm mx-auto">
                Esto puede tomar un par de minutos dependiendo de la duración de tu video y carga de los servidores de transcripción.
              </p>
            </div>

            {/* Stepper progress description */}
            <div className="p-4 rounded-2xl bg-[#09090e] border border-white/[0.06] text-zinc-300 font-medium text-sm flex items-center justify-center gap-3">
              <span className="flex h-2.5 w-2.5 relative">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-violet-400 opacity-75" />
                <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-violet-500" />
              </span>
              {jobProgress}
            </div>

            {/* Simulated stepper visually */}
            <div className="grid grid-cols-4 gap-2 pt-2">
              <div className={`h-1.5 rounded-full transition-all duration-500 ${
                ["downloading", "transcribing", "analyzing", "cropping"].includes(jobStatus || "") ? "bg-violet-500" : "bg-zinc-800"
              }`} />
              <div className={`h-1.5 rounded-full transition-all duration-500 ${
                ["transcribing", "analyzing", "cropping"].includes(jobStatus || "") ? "bg-violet-500" : "bg-zinc-800"
              }`} />
              <div className={`h-1.5 rounded-full transition-all duration-500 ${
                ["analyzing", "cropping"].includes(jobStatus || "") ? "bg-violet-500" : "bg-zinc-800"
              }`} />
              <div className={`h-1.5 rounded-full transition-all duration-500 ${
                ["cropping"].includes(jobStatus || "") ? "bg-violet-500" : "bg-zinc-800"
              }`} />
            </div>
          </div>
        )}

        {/* Error State */}
        {jobError && (
          <div className="max-w-xl w-full mx-auto backdrop-blur-md bg-red-950/10 border border-red-500/20 p-8 rounded-3xl text-center space-y-6 my-8">
            <div className="w-14 h-14 rounded-full bg-red-500/10 flex items-center justify-center mx-auto text-red-400">
              <svg className="w-8 h-8" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
              </svg>
            </div>
            <div className="space-y-2">
              <h3 className="text-lg font-bold text-white">Ocurrió un Error</h3>
              <p className="text-red-400/80 text-sm leading-relaxed">{jobError}</p>
            </div>
            <button
              onClick={() => {
                setJobError(null);
                setClips([]);
                setIsProcessing(false);
              }}
              className="px-6 py-2.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-sm font-semibold rounded-xl transition-all cursor-pointer"
            >
              Volver a Intentar
            </button>
          </div>
        )}

        {/* Step 3: Complete Studio Dashboard Dashboard View */}
        {!isProcessing && clips.length > 0 && selectedClip && (
          <div className="space-y-6 my-4">
            
            {/* Control panel header */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/[0.06] pb-5">
              <div>
                <h3 className="text-2xl font-extrabold text-white">Estudio de Edición AI</h3>
                <p className="text-zinc-500 text-sm mt-0.5">Hemos analizado tu video y generado los mejores cortos verticales.</p>
              </div>
              <button
                onClick={() => {
                  setClips([]);
                  setSelectedClip(null);
                  setYoutubeUrl("");
                  setSelectedFile(null);
                }}
                className="self-start sm:self-center px-4 py-2 bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-zinc-300 text-xs font-bold rounded-xl transition-all flex items-center gap-2 cursor-pointer"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 15l-3-3m0 0l3-3m-3 3h8M3 12a9 9 0 1118 0 9 9 0 01-18 0z" />
                </svg>
                Procesar Otro Video
              </button>
            </div>

            {/* Split layout: Clips list and active preview player */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
              
              {/* Left Column: Clips Gallery */}
              <div className="lg:col-span-4 space-y-4 lg:max-h-[650px] lg:overflow-y-auto pr-1">
                <h4 className="text-xs font-semibold text-zinc-500 tracking-wider uppercase px-1">Clips Disponibles ({clips.length})</h4>
                <div className="space-y-3">
                  {clips.map((clip) => {
                    const isSelected = selectedClip.clip_id === clip.clip_id;
                    const duration = (clip.end_time - clip.start_time).toFixed(0);
                    return (
                      <div
                        key={clip.clip_id}
                        onClick={() => setSelectedClip(clip)}
                        className={`group relative p-4 rounded-2xl border transition-all duration-300 cursor-pointer flex flex-col text-left ${
                          isSelected
                            ? "bg-violet-600/10 border-violet-500 shadow-lg shadow-violet-500/5"
                            : "bg-white/[0.01] border-white/[0.06] hover:bg-white/[0.03] hover:border-white/[0.12]"
                        }`}
                      >
                        {/* Selected Indicator Glow */}
                        {isSelected && (
                          <div className="absolute top-4 right-4 w-2 h-2 rounded-full bg-violet-400 shadow-md shadow-violet-400" />
                        )}
                        
                        <span className="text-[10px] font-bold text-violet-400 uppercase tracking-widest mb-1.5 flex items-center gap-1.5">
                          <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14.752 11.168l-3.197-2.132A1 1 0 0010 9.87v4.263a1 1 0 001.555.832l3.197-2.132a1 1 0 000-1.664z" />
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                          </svg>
                          Clip #{clip.clip_id + 1}
                        </span>

                        <h5 className="font-bold text-zinc-200 text-sm group-hover:text-white transition-colors line-clamp-1">
                          {clip.title}
                        </h5>

                        <p className="text-zinc-500 text-xs mt-2 line-clamp-2 leading-relaxed">
                          {clip.explanation}
                        </p>

                        <div className="flex items-center gap-4 mt-4 text-[10px] font-semibold text-zinc-400">
                          <span className="flex items-center gap-1">
                            <svg className="w-3 h-3 text-zinc-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                            </svg>
                            {duration} segs
                          </span>
                          <span className="flex items-center gap-1">
                            <svg className="w-3 h-3 text-zinc-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                            </svg>
                            {clip.start_time.toFixed(1)}s - {clip.end_time.toFixed(1)}s
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Right Column: Player & Copy Hub */}
              <div className="lg:col-span-8 grid grid-cols-1 md:grid-cols-12 gap-6">
                
                {/* 1. Vertical Player Preview Box */}
                <div className="md:col-span-5 flex flex-col items-center">
                  <div className="relative aspect-[9/16] w-full max-w-[270px] rounded-3xl border border-white/[0.08] overflow-hidden bg-[#09090e] shadow-2xl group flex items-center justify-center">
                    <video
                      key={selectedClip.clip_id}
                      src={selectedClip.video_url}
                      controls
                      autoPlay
                      loop
                      playsInline
                      className="w-full h-full object-cover"
                    />
                  </div>
                  
                  {/* Download Button */}
                  <button
                    onClick={() => handleDownload(selectedClip.video_url, `viral_clip_${selectedClip.clip_id}.mp4`)}
                    className="w-full max-w-[270px] mt-4 bg-emerald-600 hover:bg-emerald-500 text-white font-bold py-3 px-4 rounded-xl shadow-lg shadow-emerald-600/10 flex items-center justify-center gap-2 text-xs transition-all duration-300 hover:-translate-y-0.5 active:translate-y-0 cursor-pointer"
                  >
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                    </svg>
                    Descargar Clip MP4
                  </button>
                </div>

                {/* 2. AI Copywriting Content Hub */}
                <div className="md:col-span-7 space-y-6">
                  
                  {/* Virality justification banner */}
                  <div className="p-4 rounded-2xl bg-violet-600/[0.03] border border-violet-500/20 space-y-1.5 text-left">
                    <h5 className="text-xs font-bold text-violet-400 flex items-center gap-1.5">
                      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z" />
                      </svg>
                      ¿Por qué es viral?
                    </h5>
                    <p className="text-xs text-zinc-400 leading-relaxed font-normal">
                      {selectedClip.explanation}
                    </p>
                  </div>

                  {/* Social Copy Card */}
                  <div className="backdrop-blur-md bg-white/[0.02] border border-white/[0.06] rounded-2xl p-5 space-y-4 flex flex-col text-left">
                    
                    <div className="flex items-center justify-between border-b border-white/[0.06] pb-3">
                      <h5 className="text-sm font-bold text-zinc-300">Copia de Publicación</h5>
                      <span className="text-[10px] text-zinc-500 font-semibold uppercase tracking-wider">Optimizado por IA</span>
                    </div>

                    {/* Copy Box Tabs */}
                    <div className="grid grid-cols-3 gap-1 bg-white/[0.02] border border-white/[0.08] p-1 rounded-xl">
                      <button
                        onClick={() => setSocialTab("title")}
                        className={`py-1.5 rounded-lg text-xs font-semibold transition-all ${
                          socialTab === "title"
                            ? "bg-zinc-800 text-white shadow-sm"
                            : "text-zinc-400 hover:text-zinc-200"
                        }`}
                      >
                        Título Gancho
                      </button>
                      <button
                        onClick={() => setSocialTab("description")}
                        className={`py-1.5 rounded-lg text-xs font-semibold transition-all ${
                          socialTab === "description"
                            ? "bg-zinc-800 text-white shadow-sm"
                            : "text-zinc-400 hover:text-zinc-200"
                        }`}
                      >
                        Descripción
                      </button>
                      <button
                        onClick={() => setSocialTab("hashtags")}
                        className={`py-1.5 rounded-lg text-xs font-semibold transition-all ${
                          socialTab === "hashtags"
                            ? "bg-zinc-800 text-white shadow-sm"
                            : "text-zinc-400 hover:text-zinc-200"
                        }`}
                      >
                        Hashtags
                      </button>
                    </div>

                    {/* Dynamic text preview */}
                    <div className="relative group/copy font-sans">
                      <textarea
                        readOnly
                        value={getActiveCopyValue()}
                        className="w-full bg-[#09090e]/80 border border-white/[0.08] rounded-xl p-4 pr-12 text-sm text-zinc-300 min-h-[110px] max-h-[150px] resize-none focus:outline-none focus:ring-1 focus:ring-zinc-700 leading-relaxed font-mono"
                      />
                      <button
                        onClick={() => handleCopyText(getActiveCopyValue())}
                        className="absolute right-3 top-3 p-2 bg-white/[0.04] border border-white/[0.08] hover:bg-white/[0.08] hover:border-white/[0.12] rounded-lg text-zinc-400 hover:text-white transition-all cursor-pointer flex items-center justify-center"
                        title="Copiar texto"
                      >
                        {copiedText ? (
                          <svg className="w-4 h-4 text-emerald-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                          </svg>
                        ) : (
                          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 5H6a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2v-1M8 5a2 2 0 002 2h2a2 2 0 002-2M8 5a2 2 0 012-2h2a2 2 0 012 2m0 0h2a2 2 0 012 2v3m2 4H10m0 0l3-3m-3 3l3 3" />
                          </svg>
                        )}
                      </button>
                      
                      {copiedText && (
                        <div className="absolute right-14 top-4.5 bg-emerald-500/90 text-white text-[10px] font-bold px-2 py-0.5 rounded shadow">
                          ¡Copiado!
                        </div>
                      )}
                    </div>

                    <p className="text-[10px] text-zinc-500 italic">
                      💡 Copia el título gancho o descripción directamente para usarlos en tus Shorts o TikToks y aumentar la tasa de retención.
                    </p>

                  </div>

                  {/* Summary / Timing Info card */}
                  <div className="p-4 rounded-xl bg-white/[0.01] border border-white/[0.04] space-y-3 text-left text-xs text-zinc-400">
                    <div className="flex justify-between">
                      <span className="text-zinc-500 font-semibold">Momento en el original:</span>
                      <span className="text-zinc-300 font-mono">{selectedClip.start_time.toFixed(1)}s a {selectedClip.end_time.toFixed(1)}s</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-zinc-500 font-semibold">Duración del corto:</span>
                      <span className="text-zinc-300 font-mono">{(selectedClip.end_time - selectedClip.start_time).toFixed(1)} segundos</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-zinc-500 font-semibold">Formato de salida:</span>
                      <span className="text-zinc-300 font-mono">MP4 Vertical (9:16) H.264 / AAC</span>
                    </div>
                  </div>

                </div>

              </div>

            </div>

          </div>
        )}

      </main>

      {/* Footer */}
      <footer className="border-t border-white/[0.06] py-6 bg-[#060609]">
        <div className="max-w-7xl mx-auto px-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-zinc-500 font-medium">
          <p>© 2026 ViralAI Studio. Todos los derechos reservados.</p>
          <div className="flex gap-6">
            <a href="#" className="hover:text-zinc-300 transition-colors">Términos</a>
            <a href="#" className="hover:text-zinc-300 transition-colors">Privacidad</a>
            <a href="https://deepmind.google" target="_blank" rel="noreferrer" className="hover:text-zinc-300 transition-colors flex items-center gap-1">
              Google DeepMind Partner
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
