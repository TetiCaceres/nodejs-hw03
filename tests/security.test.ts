import { describe, it, expect, vi } from 'vitest';
import request from 'supertest';

vi.mock('../prisma/client.ts', () => ({ default: {} }));

import app from '../app.ts';

describe('helmet', () => {
  it('додає безпечні HTTP-заголовки до відповідей', async () => {
    const res = await request(app).get('/no-such-route');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['content-security-policy']).toBeDefined();
    expect(res.headers['strict-transport-security']).toBeDefined();
    expect(res.headers['x-powered-by']).toBeUndefined();
  });
});

describe('CORS', () => {
  it('дозволяє origin зі списку ALLOWED_ORIGINS', async () => {
    const res = await request(app).get('/no-such-route').set('Origin', 'http://localhost:5173');
    expect(res.headers['access-control-allow-origin']).toBe('http://localhost:5173');
  });

  it('повертає 403 для origin, якого немає у списку', async () => {
    const res = await request(app).get('/no-such-route').set('Origin', 'http://evil.example.com');
    expect(res.status).toBe(403);
    expect(res.body.message).toBe('Not allowed by CORS');
  });
});
