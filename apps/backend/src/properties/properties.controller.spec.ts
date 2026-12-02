import { Test, TestingModule } from '@nestjs/testing';
import { ForbiddenException, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PropertiesController } from './properties.controller';
import { PropertiesService } from './properties.service';
import { PropertyImagesService } from './property-images.service';
import { AuthenticationGuard } from '../guards/authentication.guard';
import { AuthorizationGuard } from '../guards/authorization.guard';
import { ROLES_KEY } from '../decorator/roles.decorator';
import { JwtService } from '@nestjs/jwt';
import { GUARDS_METADATA } from '@nestjs/common/constants';

// FileInterceptor (Multer) is not what we test here, so we replace it by an
// interceptor that does nothing. This also avoids loading Express in the test.
jest.mock('@nestjs/platform-express', () => ({
    FileInterceptor: () => class { intercept(_context: any, next: any) { return next.handle(); } },
}));

const AGENCY_A = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const AGENCY_B = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
// What AuthenticationGuard puts in req.user after checking the JWT
const reqFrom = (role: string) => ({ user: { sub: 'user-1', organizationId: AGENCY_A, role } });

describe('PropertiesController', () => {
    let controller: PropertiesController;
    const properties = { findAll: jest.fn(), findCities: jest.fn(), findOne: jest.fn(), create: jest.fn(), update: jest.fn(), archive: jest.fn() };
    const images = { upload: jest.fn(), remove: jest.fn(), findFileName: jest.fn() };

    beforeEach(async () => {
        jest.resetAllMocks();
        const module: TestingModule = await Test.createTestingModule({
            controllers: [PropertiesController],
            providers: [
                { provide: PropertiesService, useValue: properties },
                { provide: PropertyImagesService, useValue: images },
            ],
        })
            // Guards are tested separately below; here we test the controller logic
            .overrideGuard(AuthenticationGuard)
            .useValue({ canActivate: () => true })
            .overrideGuard(AuthorizationGuard)
            .useValue({ canActivate: () => true })
            .compile();

        controller = module.get<PropertiesController>(PropertiesController);
    });

    it('passes the organization from the token to the service', async () => {
        properties.findAll.mockResolvedValue([]);
        await controller.getAll({} as any, reqFrom('staff'));
        expect(properties.findAll).toHaveBeenCalledWith(AGENCY_A, {});
    });

    it('GET /properties/cities uses the organization from the token', async () => {
        properties.findCities.mockResolvedValue(['Rabat']);
        expect(await controller.getCities(reqFrom('staff'))).toEqual(['Rabat']);
        expect(properties.findCities).toHaveBeenCalledWith(AGENCY_A);
    });

    it("declares 'cities' before ':propertyId' (otherwise /properties/cities would match :propertyId)", () => {
        // Nest registers the routes in the order of the methods in the class
        const methods = Object.getOwnPropertyNames(PropertiesController.prototype);
        expect(methods.indexOf('getCities')).toBeLessThan(methods.indexOf('getOne'));
    });

    it('answers 404 (not 403) when the property is not in the user agency', async () => {
        properties.findOne.mockResolvedValue(null);
        properties.update.mockResolvedValue(null);
        properties.archive.mockResolvedValue(null);
        await expect(controller.getOne('p-1', reqFrom('owner'))).rejects.toThrow(NotFoundException);
        await expect(controller.update('p-1', {}, reqFrom('owner'))).rejects.toThrow(NotFoundException);
        await expect(controller.archive('p-1', reqFrom('owner'))).rejects.toThrow(NotFoundException);
    });

    it('answers 404 for images of a property in another agency', async () => {
        images.upload.mockResolvedValue(null);
        images.remove.mockResolvedValue(null);
        await expect(controller.uploadImage('p-1', undefined, reqFrom('owner'))).rejects.toThrow(NotFoundException);
        await expect(controller.deleteImage('p-1', 'img-1', reqFrom('owner'))).rejects.toThrow(NotFoundException);
    });

    it('GET image file: 404 for another agency, nothing sent', async () => {
        images.findFileName.mockResolvedValue(null);
        const res: any = { setHeader: jest.fn(), sendFile: jest.fn() };
        await expect(controller.serveImage('p-1', 'img-1', reqFrom('staff'), res)).rejects.toThrow(NotFoundException);
        expect(images.findFileName).toHaveBeenCalledWith('p-1', 'img-1', AGENCY_A);
        expect(res.sendFile).not.toHaveBeenCalled();
    });

    it('GET image file: sends the name stored in the DB, from the uploads folder', async () => {
        images.findFileName.mockResolvedValue('3f2b8c1e-1d2a-4c3b-9e8f-0a1b2c3d4e5f.png');
        const res: any = { setHeader: jest.fn(), sendFile: jest.fn() };
        await controller.serveImage('p-1', 'img-1', reqFrom('staff'), res);
        expect(res.sendFile).toHaveBeenCalledWith('3f2b8c1e-1d2a-4c3b-9e8f-0a1b2c3d4e5f.png', expect.objectContaining({ root: expect.any(String) }), expect.any(Function));
    });
});

describe('Property roles (staff is read-only)', () => {
    const reflector = new Reflector();
    const guard = new AuthorizationGuard(reflector);
    const proto = PropertiesController.prototype;

    // A fake ExecutionContext: the guard only needs the handler, the class and the request
    const contextFor = (handler: Function, role: string): any => ({
        getHandler: () => handler,
        getClass: () => PropertiesController,
        switchToHttp: () => ({ getRequest: () => reqFrom(role) }),
    });

    const writeRoutes = [proto.create, proto.update, proto.archive, proto.uploadImage, proto.deleteImage];

    it('every write route requires owner or moderator', () => {
        for (const handler of writeRoutes)
            expect(reflector.get(ROLES_KEY, handler)).toEqual(['owner', 'moderator']);
    });

    it('staff is refused on write routes, owner and moderator pass', () => {
        for (const handler of writeRoutes) {
            expect(() => guard.canActivate(contextFor(handler, 'staff'))).toThrow(ForbiddenException);
            expect(guard.canActivate(contextFor(handler, 'owner'))).toBe(true);
            expect(guard.canActivate(contextFor(handler, 'moderator'))).toBe(true);
        }
    });

    it('read routes have no role limit (staff can read)', () => {
        expect(reflector.get(ROLES_KEY, proto.getAll)).toBeUndefined();
        expect(reflector.get(ROLES_KEY, proto.getOne)).toBeUndefined();
        expect(reflector.get(ROLES_KEY, proto.getCities)).toBeUndefined();
        expect(reflector.get(ROLES_KEY, proto.serveImage)).toBeUndefined();
    });
});

// The photo file route, with the REAL AuthenticationGuard and real JWTs.
// (A full HTTP test needs Express, which doesn't load in Jest here, see TEAM-NOTES #3.)
describe('Photo files: token + same agency', () => {
    const jwt = new JwtService({ secret: 'test-secret' });
    const authGuard = new AuthenticationGuard(jwt);
    // Fake findFileName: same rule as the real one (property p-a1 is in agency A).
    // A plain function, not jest.fn(): resetAllMocks() above would erase a jest.fn.
    const images = {
        findFileName: async (propertyId: string, _imageId: string, organizationId: string) =>
            propertyId === 'p-a1' && organizationId === AGENCY_A ? 'x.png' : null,
    };
    const controller = new PropertiesController({} as any, images as any);

    // A fake ExecutionContext around a request with these headers
    const contextFor = (headers: Record<string, string>): any => {
        const req: any = { headers };
        return { req, switchToHttp: () => ({ getRequest: () => req }) };
    };
    const bearer = (organizationId: string) => ({ authorization: `Bearer ${jwt.sign({ sub: 'u', organizationId, role: 'staff' })}` });

    it('the route is protected by AuthenticationGuard', () => {
        const guards = Reflect.getMetadata(GUARDS_METADATA, PropertiesController.prototype.serveImage);
        expect(guards).toContain(AuthenticationGuard);
    });

    it('no token -> 401', () => {
        expect(() => authGuard.canActivate(contextFor({}))).toThrow(UnauthorizedException);
        expect(() => authGuard.canActivate(contextFor({ authorization: 'Bearer fake' }))).toThrow(UnauthorizedException);
    });

    it('user of another agency -> 404, the file is not sent', async () => {
        const context = contextFor(bearer(AGENCY_B));
        expect(authGuard.canActivate(context)).toBe(true); // a valid token...
        const res: any = { setHeader: jest.fn(), sendFile: jest.fn() };
        await expect(controller.serveImage('p-a1', 'img-1', context.req, res)).rejects.toThrow(NotFoundException); // ...but not their agency
        expect(res.sendFile).not.toHaveBeenCalled();
    });

    it('user of the same agency gets the file', async () => {
        const context = contextFor(bearer(AGENCY_A));
        expect(authGuard.canActivate(context)).toBe(true);
        const res: any = { setHeader: jest.fn(), sendFile: jest.fn() };
        await controller.serveImage('p-a1', 'img-1', context.req, res);
        expect(res.sendFile).toHaveBeenCalledWith('x.png', expect.anything(), expect.any(Function));
    });

    it('ParseUUIDPipe on both ids (so "../" never reaches the service)', () => {
        const params = Reflect.getMetadata('__routeArguments__', PropertiesController, 'serveImage');
        const pipes = Object.values(params).filter((p: any) => p.pipes?.length).map((p: any) => p.data);
        expect(pipes).toEqual(expect.arrayContaining(['propertyId', 'imageId']));
    });
});
