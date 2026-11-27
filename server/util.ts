import type { Request } from 'express';
import { ErrorHttp, todas } from './db';

export function texto(valor: unknown, campo: string, opciones: { max?: number; opcional?: boolean } = {}): string | null {
  const t = typeof valor === 'string' ? valor.trim() : '';
  if (!t) {
    if (opciones.opcional) return null;
    throw new ErrorHttp(400, `Falta el campo «${campo}».`);
  }
  if (t.length > (opciones.max ?? 200)) throw new ErrorHttp(400, `«${campo}» es demasiado largo.`);
  return t;
}

export function urlHttp(valor: unknown, campo: string): string | null {
  const t = texto(valor, campo, { opcional: true, max: 500 });
  if (!t) return null;
  try {
    const u = new URL(t);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new Error();
    return u.toString();
  } catch {
    throw new ErrorHttp(400, `«${campo}» debe ser un enlace http:// o https://.`);
  }
}

export function entero(valor: unknown, campo: string, min: number, max: number, opcional = false): number | null {
  if (valor === undefined || valor === null || valor === '') {
    if (opcional) return null;
    throw new ErrorHttp(400, `Falta el campo «${campo}».`);
  }
  const n = Number(valor);
  if (!Number.isInteger(n) || n < min || n > max) throw new ErrorHttp(400, `«${campo}» debe ser un entero entre ${min} y ${max}.`);
  return n;
}

export function decimal(valor: unknown, campo: string, min: number, max: number): number {
  const n = Number(valor);
  if (valor === '' || valor === null || valor === undefined || !Number.isFinite(n) || n < min || n > max) {
    throw new ErrorHttp(400, `«${campo}» debe ser un número entre ${min} y ${max}.`);
  }
  return n;
}

export function lista(valor: unknown): unknown[] {
  if (Array.isArray(valor)) return valor;
  if (typeof valor === 'string' && valor.trim()) {
    try {
      const v: unknown = JSON.parse(valor);
      return Array.isArray(v) ? v : [];
    } catch {
      return valor.split(',').map((s) => s.trim());
    }
  }
  return [];
}

export function cuerpo(req: Request): Record<string, unknown> {
  return (req.body ?? {}) as Record<string, unknown>;
}

export async function valoresEnum(tipo: string): Promise<string[]> {
  return (await todas<{ v: string }>(`SELECT unnest(enum_range(NULL::${tipo}))::text AS v`)).map((x) => x.v);
}

export async function enumValido(valor: unknown, tipo: string, campo: string): Promise<string> {
  const v = texto(valor, campo, { max: 60 }) as string;
  if (!(await valoresEnum(tipo)).includes(v)) throw new ErrorHttp(400, `Valor no válido para «${campo}».`);
  return v;
}

