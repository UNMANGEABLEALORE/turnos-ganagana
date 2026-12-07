/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SERVER_URL?: string;
}
interface ImportMeta {
  readonly env: ImportMetaEnv;
}

/** Google reCAPTCHA v2 (script https://www.google.com/recaptcha/api.js?render=explicit) */
interface ReCaptchaApi {
  render(el: HTMLElement, opts: Record<string, unknown>): number;
  reset(id?: number): void;
}
interface Window { grecaptcha?: ReCaptchaApi; }
