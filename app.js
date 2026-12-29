const MAX_FILE_SIZE = 100 * 1024 * 1024;
const fileInput = document.querySelector("#file-input");
const dropzone = document.querySelector("#dropzone");
const fileCard = document.querySelector("#file-card");
const fileName = document.querySelector("#file-name");
const fileMeta = document.querySelector("#file-meta");
const statusMessage = document.querySelector("#status");
const convertButton = document.querySelector("#convert-button");
const removeButton = document.querySelector("#remove-button");
const bitrateSelect = document.querySelector("#bitrate");

let selectedFile = null;

function formatBytes(bytes) {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function setStatus(message, isError = false) {
  statusMessage.textContent = message;
  statusMessage.classList.toggle("error", isError);
}

function selectFile(file) {
  if (!file) return;
  const supportedExtension = /\.(mp3|wav|m4a|aac|ogg|oga|flac|mp4|webm|mov|m4v|3gp)$/i.test(file.name);
  if (!file.type.startsWith("audio/") && !file.type.startsWith("video/") && !supportedExtension) {
    setStatus("Elige un archivo de audio o video.", true);
    return;
  }
  if (file.size > MAX_FILE_SIZE) {
    setStatus("El archivo supera el límite de 100 MB.", true);
    return;
  }

  selectedFile = file;
  fileName.textContent = file.name;
  fileMeta.textContent = `${formatBytes(file.size)} · listo para procesar`;
  fileCard.hidden = false;
  dropzone.hidden = true;
  convertButton.disabled = false;
  setStatus("");
}

function clearFile() {
  selectedFile = null;
  fileInput.value = "";
  fileCard.hidden = true;
  dropzone.hidden = false;
  convertButton.disabled = true;
  setStatus("");
}

function toInt16(samples, start, end) {
  const result = new Int16Array(end - start);
  for (let index = start; index < end; index++) {
    const sample = Math.max(-1, Math.min(1, samples[index]));
    result[index - start] = sample < 0 ? sample * 0x8000 : sample * 0x7fff;
  }
  return result;
}

function isVideoFile(file) {
  return file.type.startsWith("video/") || /\.(mp4|webm|mov|m4v|3gp)$/i.test(file.name);
}

function isMobileBrowser() {
  const userAgent = window.navigator.userAgent || "";
  return /Android|iPhone|iPad|iPod/i.test(userAgent)
    || (window.navigator.platform === "MacIntel" && window.navigator.maxTouchPoints > 1);
}

function encodeWithMediaElement(file, audioContext, bitrate) {
  if (!window.lamejs?.Mp3Encoder) {
    return Promise.reject(new Error("No se pudo cargar el codificador MP3. Revisa tu conexión a internet e inténtalo otra vez."));
  }

  return new Promise((resolve, reject) => {
    const media = document.createElement(isVideoFile(file) ? "video" : "audio");
    const sourceUrl = URL.createObjectURL(file);
    const chunks = [];
    let encoder = null;
    let settled = false;
    let source;
    let processor;
    let silentGain;

    const cleanup = () => {
      media.pause();
      media.removeEventListener("ended", onEnded);
      media.removeEventListener("error", onError);
      media.removeEventListener("timeupdate", onTimeUpdate);
      if (processor) {
        processor.onaudioprocess = null;
        processor.disconnect();
      }
      if (source) source.disconnect();
      if (silentGain) silentGain.disconnect();
      media.remove();
      URL.revokeObjectURL(sourceUrl);
    };

    const fail = (error) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(error);
    };

    const onEnded = () => {
      if (!encoder) {
        fail(new Error("No se encontró audio compatible en el archivo."));
        return;
      }
      const finalChunk = encoder.flush();
      if (finalChunk.length > 0) chunks.push(finalChunk);
      settled = true;
      cleanup();
      resolve(new Blob(chunks, { type: "audio/mpeg" }));
    };

    const onError = () => {
      fail(new Error("El dispositivo no pudo leer este formato. Prueba con un MP4/MOV con audio o un archivo MP3, M4A o WAV."));
    };

    const onTimeUpdate = () => {
      if (Number.isFinite(media.duration) && media.duration > 0) {
        const progress = Math.min(99, Math.floor((media.currentTime / media.duration) * 100));
        setStatus(`Convirtiendo en este dispositivo… ${progress}%`);
      }
    };

    try {
      media.preload = "auto";
      media.playsInline = true;
      media.setAttribute("playsinline", "");
      media.setAttribute("webkit-playsinline", "");
      media.style.position = "fixed";
      media.style.width = "1px";
      media.style.height = "1px";
      media.style.opacity = "0";
      media.style.pointerEvents = "none";
      document.body.append(media);

      source = audioContext.createMediaElementSource(media);
      processor = audioContext.createScriptProcessor(4096, 2, 2);
      silentGain = audioContext.createGain();
      silentGain.gain.value = 0;
      source.connect(processor);
      processor.connect(silentGain);
      silentGain.connect(audioContext.destination);

      processor.onaudioprocess = (event) => {
        const input = event.inputBuffer;
        const channelCount = Math.min(input.numberOfChannels, 2);
        if (channelCount === 0) return;
        if (!encoder) {
          encoder = new window.lamejs.Mp3Encoder(channelCount, audioContext.sampleRate, bitrate);
        }

        const left = toInt16(input.getChannelData(0), 0, input.length);
        const encoded = channelCount === 2
          ? encoder.encodeBuffer(left, toInt16(input.getChannelData(1), 0, input.length))
          : encoder.encodeBuffer(left);
        if (encoded.length > 0) chunks.push(encoded);
      };

      media.addEventListener("ended", onEnded);
      media.addEventListener("error", onError);
      media.addEventListener("timeupdate", onTimeUpdate);
      media.src = sourceUrl;
      media.load();

      const resumePromise = audioContext.resume();
      const playPromise = media.play();
      Promise.all([resumePromise, playPromise]).catch((error) => {
        const message = error.name === "NotAllowedError"
          ? "El navegador bloqueó la reproducción. Pulsa Convertir de nuevo y mantén esta página abierta."
          : "No se pudo iniciar la lectura del archivo en este dispositivo.";
        fail(new Error(message));
      });
    } catch (error) {
      fail(new Error("Este navegador no puede procesar este archivo. Prueba con MP3, M4A o WAV."));
    }
  });
}

function encodeMp3(audioBuffer, bitrate) {
  if (!window.lamejs?.Mp3Encoder) {
    throw new Error("No se pudo cargar el codificador MP3.");
  }
  const channelCount = Math.min(audioBuffer.numberOfChannels, 2);
  const encoder = new window.lamejs.Mp3Encoder(channelCount, audioBuffer.sampleRate, bitrate);
  const left = audioBuffer.getChannelData(0);
  const right = channelCount === 2 ? audioBuffer.getChannelData(1) : null;
  const chunks = [];
  const frameSize = 1152;

  for (let start = 0; start < audioBuffer.length; start += frameSize) {
    const end = Math.min(start + frameSize, audioBuffer.length);
    const leftChunk = toInt16(left, start, end);
    const mp3Chunk = channelCount === 2
      ? encoder.encodeBuffer(leftChunk, toInt16(right, start, end))
      : encoder.encodeBuffer(leftChunk);
    if (mp3Chunk.length > 0) chunks.push(mp3Chunk);
  }

  const finalChunk = encoder.flush();
  if (finalChunk.length > 0) chunks.push(finalChunk);
  return new Blob(chunks, { type: "audio/mpeg" });
}

async function extractAudio() {
  if (!selectedFile) return;
  convertButton.disabled = true;
  setStatus("Convirtiendo a MP3 en este dispositivo…");

  let audioContext;
  try {
    const bitrate = Number(bitrateSelect.value);
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) {
      throw new Error("Tu navegador no admite la conversión de audio. Prueba con la versión más reciente de Safari o Chrome.");
    }
    audioContext = new AudioContextClass();
    const useMediaDecoder = isVideoFile(selectedFile) || isMobileBrowser();
    let mp3;
    if (useMediaDecoder) {
      setStatus("Preparando el audio… Mantén esta página abierta durante la conversión.");
      mp3 = await encodeWithMediaElement(selectedFile, audioContext, bitrate);
    } else {
      try {
        const audioData = await selectedFile.arrayBuffer();
        const decoded = await audioContext.decodeAudioData(audioData);
        mp3 = encodeMp3(decoded, bitrate);
      } catch (decodeError) {
        console.warn("El decodificador directo no pudo leer el archivo; se probará el reproductor del dispositivo.", decodeError);
        setStatus("Probando un método compatible con más formatos…");
        mp3 = await encodeWithMediaElement(selectedFile, audioContext, bitrate);
      }
    }
    const url = URL.createObjectURL(mp3);
    const link = document.createElement("a");
    const baseName = selectedFile.name.replace(/\.[^.]+$/, "") || "audio";
    link.href = url;
    link.download = `${baseName}-${bitrate}kbps.mp3`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setStatus(`¡Listo! Se descargó el MP3 a ${bitrate} kbps.`);
  } catch (error) {
    console.error("No se pudo procesar el archivo de audio.", error);
    setStatus(error.message || "No se pudo convertir el archivo. Prueba con MP3, M4A, WAV o un MP4/MOV con audio.", true);
  } finally {
    if (audioContext && audioContext.state !== "closed") await audioContext.close();
    convertButton.disabled = false;
  }
}

fileInput.addEventListener("change", (event) => selectFile(event.target.files[0]));
removeButton.addEventListener("click", clearFile);
convertButton.addEventListener("click", extractAudio);

dropzone.addEventListener("keydown", (event) => {
  if (event.key === "Enter" || event.key === " ") {
    event.preventDefault();
    fileInput.click();
  }
});

for (const eventName of ["dragenter", "dragover"]) {
  dropzone.addEventListener(eventName, (event) => {
    event.preventDefault();
    dropzone.classList.add("drag-over");
  });
}

for (const eventName of ["dragleave", "drop"]) {
  dropzone.addEventListener(eventName, (event) => {
    event.preventDefault();
    dropzone.classList.remove("drag-over");
  });
}

dropzone.addEventListener("drop", (event) => selectFile(event.dataTransfer.files[0]));
