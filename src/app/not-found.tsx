import Link from "next/link";
export default function NotFound() {
  return <div className="p-8"><h1 className="text-xl font-semibold">Esta página no existe</h1><Link className="mt-3 inline-block text-indigo-700" href="/">Volver al inicio</Link></div>;
}
