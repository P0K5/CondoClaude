import "@testing-library/jest-dom";
import { TextDecoder, TextEncoder } from "node:util";

// jsdom doesn't provide these; Next.js server helpers pulled in by some
// components expect them at import time.
Object.assign(globalThis, { TextEncoder, TextDecoder });

// lib/supabase.ts throws at import when these are unset. Tests never talk to
// Supabase (it is mocked), so placeholder values are enough.
process.env.NEXT_PUBLIC_SUPABASE_URL ??= "http://localhost:54321";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??= "test-anon-key";

// Component tests import server actions, which import Auth.js. next-auth ships
// ESM that Jest can't load, and no component test needs real auth — stub the
// app's two auth entry points. A test can still override with its own jest.mock.
jest.mock("@/lib/auth", () => ({
  auth: jest.fn(async () => null),
  signIn: jest.fn(),
  signOut: jest.fn(),
  handlers: {},
  authConfig: {},
}));
// @react-pdf/renderer is ESM-only too; component tests never render PDFs
// (PDF templates are covered by the tsx test scripts).
jest.mock(
  "@react-pdf/renderer",
  () => ({
    Document: () => null,
    Page: () => null,
    View: () => null,
    Text: () => null,
    Image: () => null,
    Link: () => null,
    Font: { register: jest.fn() },
    StyleSheet: { create: <T>(styles: T) => styles },
    renderToStream: jest.fn(),
    renderToBuffer: jest.fn(),
    pdf: jest.fn(),
  }),
  { virtual: true },
);
jest.mock("@/lib/auth/session", () => ({
  getServerSession: jest.fn(async () => null),
  useSession: jest.fn(() => ({ data: null, status: "unauthenticated" })),
  SessionProvider: ({ children }: { children: unknown }) => children,
}));
// next-intl/server ships ESM too, and is pulled in transitively by server
// actions that resolve a request-scoped translator (e.g. getOutstandingChargesForFormAction,
// #263). Component tests exercise translations via their own `useTranslations`
// mock (from `next-intl`), never this one — a plain key echo is enough.
jest.mock("next-intl/server", () => ({
  getTranslations: jest.fn(
    async (arg?: string | { namespace?: string }) => (key: string) =>
      typeof arg === "string" ? `${arg}.${key}` : key,
  ),
  getLocale: jest.fn(async () => "pt"),
  setRequestLocale: jest.fn(),
}));
