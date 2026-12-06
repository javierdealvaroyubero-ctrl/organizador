import type { MetadataRoute } from "next";

/** Para instalar la app en el móvil («Añadir a pantalla de inicio»): se abre a pantalla completa, como una app. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Organizador",
    short_name: "Organizador",
    description: "Organización personal: calendario, objetivos, estudios y entrenamientos.",
    lang: "es",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#f6f6f4",
    theme_color: "#4f46e5",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
