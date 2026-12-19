"use client";

import { useFormStatus } from "react-dom";
import { useActionState } from "react";
import { setupAction, loginAction, type LoginFormState } from "./actions";
import { AdminPasswordField } from "../_components/AdminPasswordField";

const initialState: LoginFormState = { error: null };

function LoginSubmitButton({setup}:{setup:boolean}) {
  const { pending } = useFormStatus();

  return (
    <button
      type="submit"
      disabled={pending}
      className={`mt-2 w-full h-9 rounded-full text-xs font-semibold ${
        pending
          ? "bg-blue-600/60 text-black cursor-wait"
          : "bg-blue-600 text-white hover:bg-blue-500"
      }`}
    >
      {pending ? "Please wait…" : setup ? "Create admin" : "Log in"}
    </button>
  );
}

export default function LoginForm({setup=false}:{setup?:boolean}) {
  const [state, formAction] = useActionState(setup ? setupAction : loginAction, initialState);

  return (
    <form action={formAction} className="space-y-3">
      {state.error && (
        <div className="text-[11px] text-red-400">{state.error}</div>
      )}

      <div className="space-y-1">
        <label className="block text-xs text-white/70">Email</label>
        <input
          type="email"
          name="email"
          required
          className="w-full h-9 rounded-md bg-black/40 border border-white/20 px-3 text-sm"
          placeholder="admin@example.com"
        />
      </div>

      <AdminPasswordField label="Password" name="password" required />

      {setup && <>
        <AdminPasswordField label="Confirm password" name="confirm" required />
        <label className="block text-xs text-white/70">One-time setup code
          <input name="code" type="password" autoComplete="off" required minLength={64} maxLength={64}
            className="mt-1 h-10 w-full rounded-md border border-white/20 bg-black/40 px-3"/>
        </label>
      </>}
      <LoginSubmitButton setup={setup}/>
    </form>
  );
}

