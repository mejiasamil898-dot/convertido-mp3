# CONVERTIDO Mp3

Conversor web que procesa archivos de audio y video directamente en el navegador y permite exportarlos como MP3 a 320 o 192 kbps.

## Uso

Abre el sitio, selecciona un archivo propio o autorizado de hasta 100 MB, elige la calidad y pulsa **Convertir y descargar MP3**. Los archivos no se envían a un servidor. El codificador LAME.js se carga desde jsDelivr, así que se necesita conexión a internet.

El sitio no descarga audio desde enlaces de YouTube. Para convertir un video propio, utiliza el archivo original o expórtalo desde YouTube Studio.

## Desarrollo local

Sirve esta carpeta con cualquier servidor estático, por ejemplo:

```sh
python3 -m http.server 8000
```

Después abre `http://localhost:8000`.
