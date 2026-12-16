import React from 'react';
import {BrandMark} from './Brand';

interface AuthShellProps {
  title: string;
  subtitle: string;
  children: React.ReactNode;
}

/** Split-screen frame for the Sign In and Register pages: a calm welcome left, the form on a paper card right. */
export function AuthShell({title, subtitle, children}: AuthShellProps) {
  return (
    <div className="relative min-h-screen overflow-hidden bg-slate-50 lg:grid lg:grid-cols-[1fr_minmax(0,560px)]">
      <aside className="relative hidden lg:flex flex-col gap-5 p-14">
        <div aria-hidden="true" className="blob-1 absolute left-10 top-36 h-[30rem] w-[32rem] bg-[#E6D5C0]" />
        <div aria-hidden="true" className="blob-2 absolute left-[22rem] top-[26rem] h-60 w-64 bg-[#C99B6D] opacity-50" />

        <span className="relative flex items-center gap-2.5 font-serif text-2xl text-slate-900">
          <BrandMark />
          Meridian
        </span>

        <div className="relative mt-auto max-w-xl">
          <h2 className="text-6xl leading-[1.04] text-slate-900">
            A calmer way
            <br />
            to see <em className="italic">your</em> doctor.
          </h2>
          <p className="mt-5 max-w-md text-[17px] leading-relaxed text-slate-700">
            Pick a time that suits you, change it up to two hours before, and we&rsquo;ll email you
            every step.
          </p>
          <p className="hand-note mt-4 text-[1.7rem] text-teal-700">&mdash; the Meridian team, Islamabad</p>
        </div>
      </aside>

      <main className="relative flex min-h-screen items-center justify-center p-5 sm:p-10">
        <div
          className="w-full max-w-[440px] bg-white p-8 sm:p-10 lg:rotate-[0.6deg]"
          style={{borderRadius: '30px 36px 28px 34px', boxShadow: '0 22px 50px -18px rgba(92,58,32,0.28)'}}
        >
          <div className="lg:hidden mb-6 flex items-center gap-2.5 font-serif text-2xl">
            <BrandMark />
            Meridian
          </div>
          <h1 className="text-[2.1rem] leading-tight text-slate-900">{title}</h1>
          <p className="mt-1.5 text-sm text-slate-600">{subtitle}</p>
          <div className="mt-7">{children}</div>
        </div>
      </main>
    </div>
  );
}

interface FieldProps {
  id: string;
  label: string;
  error?: string;
  children: React.ReactNode;
}

/** A labelled form field with its error message shown under it (on the page, not a browser pop-up). */
export function Field({id, label, error, children}: FieldProps) {
  return (
    <div>
      <label htmlFor={id} className="block text-[13px] font-semibold text-slate-700 mb-1.5">
        {label}
      </label>
      {children}
      {error && (
        <p id={`${id}-error`} className="mt-1.5 text-sm text-rose-700" data-testid={`${id}-error`}>
          {error}
        </p>
      )}
    </div>
  );
}

export function inputClass(hasError: boolean): string {
  return `w-full rounded-2xl border-[1.5px] px-4 py-3 text-[15px] text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-offset-1 ${
    hasError
      ? 'border-rose-500 focus:ring-rose-400 bg-rose-50/50'
      : 'border-slate-200 focus:border-teal-400 focus:ring-teal-200 bg-white'
  }`;
}
