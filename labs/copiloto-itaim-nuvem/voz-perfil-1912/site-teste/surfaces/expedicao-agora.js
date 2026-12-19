export function modeloExpedicao(v, now){ if(!v||now-v.observed_at>46000) return null; return v.__modelo; }
