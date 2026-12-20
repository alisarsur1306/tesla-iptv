import type { IncomingMessage, ServerResponse } from 'node:http';

export declare const HOME_ROWS: { id: string; category?: string; search?: boolean; ttl: number }[];
export declare function homeRowRequest(row: { id: string; category?: string }, region: string, lang: string): { path: string; isSearch: boolean; params: Record<string, string> };
export declare function handleYouTube(req: IncomingMessage, res: ServerResponse, options?: { fetchImpl?: typeof fetch }): Promise<void>;
export declare function handleServicesConfig(req: IncomingMessage, res: ServerResponse): void;
export declare function _resetYouTubeState(): void;
