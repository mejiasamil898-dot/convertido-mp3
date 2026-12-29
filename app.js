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
  if (!file.type.startsWith("audio/") && !file.type.startsWith("video/")) {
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
    audioContext = new AudioContext();
    const audioData = await selectedFile.arrayBuffer();
    const decoded = await audioContext.decodeAudioData(audioData);
    const mp3 = encodeMp3(decoded, bitrate);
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
    setStatus(error.message || "No se pudo convertir este archivo a MP3.", true);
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
