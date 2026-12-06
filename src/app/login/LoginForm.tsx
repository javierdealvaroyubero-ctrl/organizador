"use client";

import { useActionState } from "react";
import { CalendarDays } from "lucide-react";
import { activateAction, signInAction, signOutAction, type LoginState } from "./actions";

/** Pantalla de entrada. La primera vez, crea la cuenta (con el código de activación). */
export function LoginForm({ firstTime, noAccess }: { firstTime: boolean; noAccess: boolean }) {
  const [state, action, pending] = useActionState<LoginState, FormData>(firstTime ? activateAction : signInAction, undefined);
  const field = "flex flex-col gap-1.5 text-sm font-medium";
  return (
    <main className="flex min-h-dvh items-center justify-center bg-[#f6f6f8] px-4 py-10">
      <div className="flex w-full max-w-sm flex-col gap-6">
        <div className="flex items-center gap-2.5">
          <span className="flex size-10 items-center justify-center rounded-xl bg-brand text-white"><CalendarDays size={22} aria-hidden /></span>
          <span className="text-xl font-semibold tracking-tight">Organizador</span>
        </div>
        {noAccess && (
          <form action={signOutAction} className="card flex flex-col gap-3 border-amber-200 bg-amber-50">
            <p className="text-sm text-amber-900">Esta cuenta no tiene acceso a la app. Cierra la sesión y entra con la tuya.</p>
            <button className="btn self-start">Cerrar sesión</button>
          </form>
        )}
        <form action={action} className="card flex flex-col gap-4">
          <div>
            <h1 className="text-lg font-semibold">{firstTime ? "Crea tu cuenta" : "Entrar"}</h1>
            <p className="mt-1 text-sm text-muted">{firstTime
              ? "Solo la primera vez. Después, la app solo se abre con este correo y esta contraseña."
              : "Escribe tu correo y tu contraseña."}</p>
          </div>
          <label className={field}>Correo
            <input className="input" name="email" type="email" autoComplete="email" inputMode="email" required defaultValue={state?.email} />
          </label>
          <label className={field}>Contraseña
            <input className="input" name="password" type="password" autoComplete={firstTime ? "new-password" : "current-password"} required minLength={firstTime ? 8 : undefined} />
          </label>
          {firstTime && (
            <>
              <label className={field}>Repite la contraseña
                <input className="input" name="repeat" type="password" autoComplete="new-password" required />
              </label>
              <label className={field}>Código de activación
                <input className="input uppercase" name="code" autoComplete="off" autoCapitalize="characters" required />
                <span className="text-xs font-normal text-muted">Te lo he dado en el chat.</span>
              </label>
            </>
          )}
          {state?.error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{state.error}</p>}
          <button className="btn btn-primary justify-center" disabled={pending}>{pending ? "Un momento…" : firstTime ? "Crear mi cuenta" : "Entrar"}</button>
        </form>
      </div>
    </main>
  );
}
