import { BadRequestException } from '@nestjs/common';
import { writeFile } from 'fs/promises';
import { PropertyImagesService, detectImageType, SAFE_FILENAME, MAX_IMAGES_PER_PROPERTY } from './property-images.service';

// Replace the file system functions: the tests must not write real files.
jest.mock('fs/promises', () => ({
    mkdir: jest.fn(async () => undefined),
    writeFile: jest.fn(async () => undefined),
    unlink: jest.fn(async () => undefined),
}));

const AGENCY_A = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const AGENCY_B = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';

const PNG_BYTES = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const fileOf = (buffer: Buffer) => ({ originalname: 'photo.png', mimetype: 'image/png', size: buffer.length, buffer });

function makeFakePrisma(imageCount = 0) {
    return {
        // property p-a1 belongs to agency A only
        properties: {
            findFirst: jest.fn(async ({ where }: any) =>
                where.id === 'p-a1' && where.organization_id === AGENCY_A ? { id: 'p-a1' } : null),
        },
        property_images: {
            count: jest.fn(async () => imageCount),
            create: jest.fn(async ({ data }: any) => ({ id: 'img-new', ...data })),
            findFirst: jest.fn(async ({ where }: any) =>
                where.id === 'img-1' && where.property_id === 'p-a1'
                    ? { id: 'img-1', property_id: 'p-a1', image_url: '/properties/images/file/x.png' }
                    : null),
            findMany: jest.fn(async () => []),
            delete: jest.fn(async () => ({})),
            update: jest.fn(),
        },
        $transaction: jest.fn(async () => []),
    };
}

describe('detectImageType (checks the real bytes)', () => {
    it('recognises jpg, png and webp', () => {
        expect(detectImageType(Buffer.from([0xff, 0xd8, 0xff, 0xe0]))).toBe('jpg');
        expect(detectImageType(PNG_BYTES)).toBe('png');
        expect(detectImageType(Buffer.from('RIFF\x00\x00\x00\x00WEBPVP8 ', 'ascii'))).toBe('webp');
    });

    it('refuses other files, even named .png', () => {
        expect(detectImageType(Buffer.from('<script>alert(1)</script>'))).toBeNull();
        expect(detectImageType(Buffer.from('GIF89a'))).toBeNull();
        expect(detectImageType(Buffer.alloc(0))).toBeNull();
    });
});

describe('SAFE_FILENAME', () => {
    it('only accepts <uuid>.<jpg|png|webp>', () => {
        expect(SAFE_FILENAME.test('3f2b8c1e-1d2a-4c3b-9e8f-0a1b2c3d4e5f.png')).toBe(true);
        expect(SAFE_FILENAME.test('../../.env')).toBe(false);
        expect(SAFE_FILENAME.test('3f2b8c1e-1d2a-4c3b-9e8f-0a1b2c3d4e5f.html')).toBe(false);
    });
});

describe('PropertyImagesService', () => {
    beforeEach(() => jest.clearAllMocks());

    it('upload: another agency property -> null, nothing written', async () => {
        const prisma = makeFakePrisma();
        const service = new PropertyImagesService(prisma as any);
        expect(await service.upload('p-a1', AGENCY_B, fileOf(PNG_BYTES))).toBeNull();
        expect(writeFile).not.toHaveBeenCalled();
        expect(prisma.property_images.create).not.toHaveBeenCalled();
    });

    it('upload: refuses a missing file and a non-image file', async () => {
        const service = new PropertyImagesService(makeFakePrisma() as any);
        await expect(service.upload('p-a1', AGENCY_A, undefined)).rejects.toThrow(BadRequestException);
        await expect(service.upload('p-a1', AGENCY_A, fileOf(Buffer.from('hello')))).rejects.toThrow(BadRequestException);
        expect(writeFile).not.toHaveBeenCalled();
    });

    it(`upload: refuses image number ${MAX_IMAGES_PER_PROPERTY + 1}`, async () => {
        const service = new PropertyImagesService(makeFakePrisma(MAX_IMAGES_PER_PROPERTY) as any);
        await expect(service.upload('p-a1', AGENCY_A, fileOf(PNG_BYTES))).rejects.toThrow(BadRequestException);
    });

    it('upload: saves with a random name, first image is the cover (display_order 0)', async () => {
        const prisma = makeFakePrisma(0);
        const service = new PropertyImagesService(prisma as any);
        const image = await service.upload('p-a1', AGENCY_A, fileOf(PNG_BYTES));
        expect(image?.display_order).toBe(0);
        const filename = image!.image_url.split('/').pop()!;
        expect(SAFE_FILENAME.test(filename)).toBe(true); // uuid name, not "photo.png"
        expect(writeFile).toHaveBeenCalledTimes(1);
    });

    it('remove: image of another agency or another property -> null, nothing deleted', async () => {
        const prisma = makeFakePrisma();
        const service = new PropertyImagesService(prisma as any);
        expect(await service.remove('p-a1', 'img-1', AGENCY_B)).toBeNull();
        expect(await service.remove('p-a1', 'img-of-other-property', AGENCY_A)).toBeNull();
        expect(prisma.property_images.delete).not.toHaveBeenCalled();
    });

    it('remove: deletes own image and renumbers the rest', async () => {
        const prisma = makeFakePrisma();
        const service = new PropertyImagesService(prisma as any);
        expect(await service.remove('p-a1', 'img-1', AGENCY_A)).not.toBeNull();
        expect(prisma.property_images.delete).toHaveBeenCalledWith({ where: { id: 'img-1' } });
        expect(prisma.$transaction).toHaveBeenCalled();
    });

    it('upload: saves only the file name (no public URL)', async () => {
        const service = new PropertyImagesService(makeFakePrisma(0) as any);
        const image = await service.upload('p-a1', AGENCY_A, fileOf(PNG_BYTES));
        expect(SAFE_FILENAME.test(image!.image_url)).toBe(true);
    });
});

describe('PropertyImagesService.findFileName (who can read a file)', () => {
    const GOOD = '3f2b8c1e-1d2a-4c3b-9e8f-0a1b2c3d4e5f.png';
    // A fake prisma where img-1 of p-a1 has the stored name `stored`
    const prismaWith = (stored: string) => {
        const prisma = makeFakePrisma();
        prisma.property_images.findFirst = jest.fn(async ({ where }: any) =>
            where.id === 'img-1' && where.property_id === 'p-a1' ? { image_url: stored } : null) as any;
        return prisma;
    };

    it('returns the stored name for the same agency (old and new formats)', async () => {
        expect(await new PropertyImagesService(prismaWith(GOOD) as any).findFileName('p-a1', 'img-1', AGENCY_A)).toBe(GOOD);
        const old = prismaWith('/properties/images/file/' + GOOD);
        expect(await new PropertyImagesService(old as any).findFileName('p-a1', 'img-1', AGENCY_A)).toBe(GOOD);
    });

    it('returns null for another agency, another property, or a strange stored name', async () => {
        const service = new PropertyImagesService(prismaWith(GOOD) as any);
        expect(await service.findFileName('p-a1', 'img-1', AGENCY_B)).toBeNull();
        expect(await service.findFileName('p-a1', 'img-2', AGENCY_A)).toBeNull();
        const bad = new PropertyImagesService(prismaWith('../../.env') as any);
        expect(await bad.findFileName('p-a1', 'img-1', AGENCY_A)).toBeNull();
    });
});
