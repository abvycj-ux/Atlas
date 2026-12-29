import type { Work, Hit } from "../src/model";
export function compact(value?: string): string;
export function identity(q: string, kind: string): string;
export function matches(hit: Hit, q: string): boolean;
export function localSearch(q: string): (work: Work) => boolean;
