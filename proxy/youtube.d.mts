import type { IncomingMessage, ServerResponse } from 'node:http';

export declare function handleYouTube(req: IncomingMessage, res: ServerResponse, options?: { fetchImpl?: typeof fetch }): Promise<void>;
export declare function buildYouTubeRequest(kind: 'search' | 'popular', query?: { q?: string; region?: string; lang?: string }, apiKey?: string): { url: string; units: number };
export declare function _resetYouTubeState(): void;
export declare function handleServicesConfig(req: IncomingMessage, res: ServerResponse): void;
