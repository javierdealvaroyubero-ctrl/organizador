import { Home, CalendarDays, Target, BookOpen, Dumbbell, Sparkles, BarChart3, SlidersHorizontal, type LucideIcon } from "lucide-react";

export type NavItem = { href: string; label: string; icon: LucideIcon };

export const NAV: NavItem[] = [
  { href: "/", label: "Inicio", icon: Home },
  { href: "/calendario", label: "Calendario", icon: CalendarDays },
  { href: "/objetivos", label: "Objetivos", icon: Target },
  { href: "/estudios", label: "Estudios", icon: BookOpen },
  { href: "/entrenamientos", label: "Entrenamientos", icon: Dumbbell },
  { href: "/asistente", label: "Asistente", icon: Sparkles },
  { href: "/estadisticas", label: "Estadísticas", icon: BarChart3 },
  { href: "/configuracion", label: "Configuración", icon: SlidersHorizontal },
];

/** En el móvil: cuatro accesos directos y «Más» para el resto. */
export const MOBILE_MAIN = ["/", "/calendario", "/objetivos", "/estudios"];
