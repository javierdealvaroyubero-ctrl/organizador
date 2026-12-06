"use client";
export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="flex flex-col items-start gap-3 p-8">
      <h1 className="text-xl font-semibold">Algo ha fallado al cargar esta pantalla</h1>
      <p className="text-sm text-muted">Tus datos no se han perdido. Prueba de nuevo y, si se repite, avísame.</p>
      <button className="btn btn-primary" onClick={reset}>Reintentar</button>
    </div>
  );
}
