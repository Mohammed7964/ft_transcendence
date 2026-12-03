import { BadRequestException } from '@nestjs/common';
import { writeFile } from 'fs/promises';
import { PayloadTooLargeException } from '@nestjs/common';
import { PropertyImagesService, detectFileType, SAFE_FILENAME, MAX_IMAGES_PER_PROPERTY, MAX_PDFS_PER_PROPERTY, MAX_IMAGE_SIZE, ONLY_PDFS, ONLY_PHOTOS } from './property-images.service';

// Replace the file system functions: the tests must not write real files.
jest.mock('fs/promises', () => ({
    mkdir: jest.fn(async () => undefined),
    writeFile: jest.fn(async () => undefined),
    unlink: jest.fn(async () => undefined),
}));

const AGENCY_A = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const AGENCY_B = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';

const PNG_BYTES = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const PDF_BYTES = Buffer.from('%PDF-1.7\n%...', 'ascii');
const fileOf = (buffer: Buffer, size = buffer.length) => ({ originalname: 'photo.png', mimetype: 'image/png', size, buffer });

function makeFakePrisma(imageCount = 0): any {
    const prisma: any = {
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
        // Interactive transaction: the service gets a "tx" client; here tx = this same fake
        $transaction: jest.fn(async (work: any) => work(prisma)),
        // lockProperty(): SELECT ... FOR UPDATE
        $queryRaw: jest.fn(async () => []),
    };
    return prisma;
}

describe('detectFileType (checks the real bytes)', () => {
    it('recognises jpg, png, webp and pdf', () => {
        expect(detectFileType(PDF_BYTES)).toBe('pdf');
        expect(detectFileType(Buffer.from([0xff, 0xd8, 0xff, 0xe0]))).toBe('jpg');
        expect(detectFileType(PNG_BYTES)).toBe('png');
        expect(detectFileType(Buffer.from('RIFF\x00\x00\x00\x00WEBPVP8 ', 'ascii'))).toBe('webp');
    });

    it('refuses other files, even named .png', () => {
        expect(detectFileType(Buffer.from('<script>alert(1)</script>'))).toBeNull();
        expect(detectFileType(Buffer.from('GIF89a'))).toBeNull();
        expect(detectFileType(Buffer.alloc(0))).toBeNull();
    });
});

describe('SAFE_FILENAME', () => {
    it('only accepts <uuid>.<jpg|png|webp>', () => {
        expect(SAFE_FILENAME.test('3f2b8c1e-1d2a-4c3b-9e8f-0a1b2c3d4e5f.png')).toBe(true);
        expect(SAFE_FILENAME.test('../../.env')).toBe(false);
        expect(SAFE_FILENAME.test('3f2b8c1e-1d2a-4c3b-9e8f-0a1b2c3d4e5f.html')).toBe(false);
        expect(SAFE_FILENAME.test('3f2b8c1e-1d2a-4c3b-9e8f-0a1b2c3d4e5f.pdf')).toBe(true);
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
        expect(prisma.$queryRaw).toHaveBeenCalled(); // property row locked first
    });

    it('upload: locks the property row BEFORE counting (two uploads at once cannot pass the limit)', async () => {
        const prisma = makeFakePrisma(0);
        await new PropertyImagesService(prisma as any).upload('p-a1', AGENCY_A, fileOf(PNG_BYTES));
        expect(prisma.$transaction).toHaveBeenCalledTimes(1);
        const lockOrder = prisma.$queryRaw.mock.invocationCallOrder[0];
        const countOrder = prisma.property_images.count.mock.invocationCallOrder[0];
        expect(lockOrder).toBeLessThan(countOrder);
        // the SQL really asks for a row lock
        const sqlParts: string[] = (prisma.$queryRaw.mock.calls[0] as any)[0];
        expect(sqlParts.join('?')).toContain('FOR UPDATE');
    });

    it('upload: limit reached inside the transaction -> the file written on disk is removed', async () => {
        const { unlink } = jest.requireMock('fs/promises');
        const service = new PropertyImagesService(makeFakePrisma(MAX_IMAGES_PER_PROPERTY) as any);
        await expect(service.upload('p-a1', AGENCY_A, fileOf(PNG_BYTES))).rejects.toThrow(BadRequestException);
        expect(unlink).toHaveBeenCalledTimes(1);
    });

    it('upload: a PDF is accepted, saved as <uuid>.pdf and counted with the PDFs only', async () => {
        const prisma = makeFakePrisma(0);
        const service = new PropertyImagesService(prisma as any);
        const doc = await service.upload('p-a1', AGENCY_A, fileOf(PDF_BYTES));
        expect(doc!.image_url).toMatch(/^[0-9a-f-]{36}\.pdf$/);
        expect(prisma.property_images.count).toHaveBeenCalledWith({ where: { property_id: 'p-a1', ...ONLY_PDFS } });
    });

    it('upload: photos are counted without the PDFs', async () => {
        const prisma = makeFakePrisma(0);
        await new PropertyImagesService(prisma as any).upload('p-a1', AGENCY_A, fileOf(PNG_BYTES));
        expect(prisma.property_images.count).toHaveBeenCalledWith({ where: { property_id: 'p-a1', ...ONLY_PHOTOS } });
    });

    it(`upload: refuses PDF number ${MAX_PDFS_PER_PROPERTY + 1}`, async () => {
        const service = new PropertyImagesService(makeFakePrisma(MAX_PDFS_PER_PROPERTY) as any);
        await expect(service.upload('p-a1', AGENCY_A, fileOf(PDF_BYTES))).rejects.toThrow(BadRequestException);
    });

    it('upload: a photo over 5 MB -> 413 (PDFs may go up to 10 MB)', async () => {
        const service = new PropertyImagesService(makeFakePrisma(0) as any);
        await expect(service.upload('p-a1', AGENCY_A, fileOf(PNG_BYTES, MAX_IMAGE_SIZE + 1))).rejects.toThrow(PayloadTooLargeException);
        expect(await service.upload('p-a1', AGENCY_A, fileOf(PDF_BYTES, MAX_IMAGE_SIZE + 1))).not.toBeNull();
    });

    it('upload: a file named .pdf that is really HTML is refused', async () => {
        const service = new PropertyImagesService(makeFakePrisma(0) as any);
        await expect(service.upload('p-a1', AGENCY_A, fileOf(Buffer.from('<html><script>alert(1)</script>')))).rejects.toThrow(BadRequestException);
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
