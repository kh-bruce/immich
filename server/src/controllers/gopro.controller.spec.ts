import request from 'supertest';
import { GoproController } from 'src/controllers/gopro.controller.js';
import { GoproService } from 'src/services/gopro.service.js';
import { factory } from 'test/small.factory.js';
import { ControllerContext, controllerSetup, mockBaseService } from 'test/utils.js';

describe(GoproController.name, () => {
  let ctx: ControllerContext;
  const service = mockBaseService(GoproService);

  beforeAll(async () => {
    ctx = await controllerSetup(GoproController, [{ provide: GoproService, useValue: service }]);
    return () => ctx.close();
  });

  beforeEach(() => {
    service.resetAllMocks();
    ctx.reset();
  });

  describe('GET /assets/:id/gopro', () => {
    it('should be an authenticated route', async () => {
      await request(ctx.getHttpServer()).get(`/assets/${factory.uuid()}/gopro`);
      expect(ctx.authenticate).toHaveBeenCalled();
    });

    it('should require a valid uuid', async () => {
      const { status, body } = await request(ctx.getHttpServer()).get(`/assets/123/gopro`);
      expect(status).toBe(400);
      expect(body).toEqual(factory.responses.validationError([{ path: ['id'], message: 'Invalid UUID' }]));
    });

    it('should return what the service returns', async () => {
      const id = factory.uuid();
      service.getForAsset.mockResolvedValue({ gopro: null });

      const { status, body } = await request(ctx.getHttpServer()).get(`/assets/${id}/gopro`);

      expect(status).toBe(200);
      expect(body).toEqual({ gopro: null });
      expect(service.getForAsset).toHaveBeenCalledWith(undefined, id);
    });
  });

  describe('GET /assets/:id/gopro/trails', () => {
    it('should be an authenticated route', async () => {
      await request(ctx.getHttpServer()).get(`/assets/${factory.uuid()}/gopro/trails`);
      expect(ctx.authenticate).toHaveBeenCalled();
    });

    it('should require a valid uuid', async () => {
      const { status, body } = await request(ctx.getHttpServer()).get(`/assets/123/gopro/trails`);
      expect(status).toBe(400);
      expect(body).toEqual(factory.responses.validationError([{ path: ['id'], message: 'Invalid UUID' }]));
    });

    it('should return what the service returns', async () => {
      const id = factory.uuid();
      service.getTrails.mockResolvedValue({ map: null });

      const { status, body } = await request(ctx.getHttpServer()).get(`/assets/${id}/gopro/trails`);

      expect(status).toBe(200);
      expect(body).toEqual({ map: null });
      expect(service.getTrails).toHaveBeenCalledWith(undefined, id);
    });
  });
});
