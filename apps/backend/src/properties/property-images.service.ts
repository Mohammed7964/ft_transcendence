import { BadRequestException, Injectable, PayloadTooLargeException } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { mkdir, unlink, writeFile } from 'fs/promises';
import { basename, join } from 'path';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

export const UPLOAD_DIR = join(process.cwd(), 'uploads', 'properties');
export const MAX_IMAGE_SIZE = 5 * 1024 * 1024;
export const MAX_PDF_SIZE = 10 * 1024 * 1024;
export const MAX_IMAGES_PER_PROPERTY = 10;
export const MAX_PDFS_PER_PROPERTY = 3;
export const SAFE_FILENAME = /^[0-9a-f-]{36}\.(jpg|png|webp|pdf)$/;

export const ONLY_PDFS = { image_url: { endsWith: '.pdf' } };
export const ONLY_PHOTOS = { NOT: ONLY_PDFS };

export interface UploadedImageFile {
    originalname: string;
    mimetype: string;
    size: number;
    buffer: Buffer;
}

export function detectFileType(buffer: Buffer): 'jpg' | 'png' | 'webp' | 'pdf' | null {
    const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff)
        return 'jpg';
    if (buffer.length >= 8 && buffer.subarray(0, 8).equals(PNG_SIGNATURE))
        return 'png';
    if (buffer.length >= 12 && buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP')
        return 'webp';
    if (buffer.length >= 5 && buffer.toString('ascii', 0, 5) === '%PDF-')
        return 'pdf';
    return null;
}

@Injectable()
export class PropertyImagesService {
    constructor(private prisma: PrismaService) {}

    private findProperty(propertyId: string, organizationId: string) {
        return this.prisma.properties.findFirst({
            where: { id: propertyId, organization_id: organizationId },
            select: { id: true },
        });
    }

    async upload(propertyId: string, organizationId: string, file: UploadedImageFile | undefined) {
        if (!file)
            throw new BadRequestException('file is required (form field name: "file")');
        const property = await this.findProperty(propertyId, organizationId);
        if (!property)
            return null;
        const extension = detectFileType(file.buffer);
        if (!extension)
            throw new BadRequestException('file must be a JPG, PNG or WEBP image, or a PDF');
        const isPdf = extension === 'pdf';
        if (file.size > (isPdf ? MAX_PDF_SIZE : MAX_IMAGE_SIZE))
            throw new PayloadTooLargeException(isPdf ? 'A PDF must be 10 MB max' : 'A photo must be 5 MB max');
        const filename = `${randomUUID()}.${extension}`;
        await mkdir(UPLOAD_DIR, { recursive: true });
        await writeFile(join(UPLOAD_DIR, filename), file.buffer);
        try {
            return await this.prisma.$transaction(async (tx) => {
                await lockProperty(tx, propertyId);
                const count = await tx.property_images.count({
                    where: { property_id: propertyId, ...(isPdf ? ONLY_PDFS : ONLY_PHOTOS) },
                });
                if (isPdf && count >= MAX_PDFS_PER_PROPERTY)
                    throw new BadRequestException(`A property can have at most ${MAX_PDFS_PER_PROPERTY} PDFs`);
                if (!isPdf && count >= MAX_IMAGES_PER_PROPERTY)
                    throw new BadRequestException(`A property can have at most ${MAX_IMAGES_PER_PROPERTY} images`);
                return tx.property_images.create({
                    data: {
                        property_id: propertyId,
                        image_url: filename,
                        display_order: count,
                    },
                });
            });
        } catch (error) {
            await unlink(join(UPLOAD_DIR, filename)).catch(() => {});
            throw error;
        }
    }

    async findAvailablePhoto(propertyId: string, imageId: string, organizationId: string) {
        const image = await this.prisma.property_images.findFirst({
            where: { id: imageId, property_id: propertyId, properties: { organization_id: organizationId, status: 'available' }, ...ONLY_PHOTOS },
            select: { image_url: true },
        });
        if (!image) return null;
        const name = basename(image.image_url);
        return SAFE_FILENAME.test(name) && !name.endsWith('.pdf') ? name : null;
    }

    async findFileName(propertyId: string, imageId: string, organizationId: string) {
        const property = await this.findProperty(propertyId, organizationId);
        if (!property)
            return null;
        const image = await this.prisma.property_images.findFirst({
            where: { id: imageId, property_id: propertyId },
            select: { image_url: true },
        });
        if (!image)
            return null;
        const filename = basename(image.image_url);
        return SAFE_FILENAME.test(filename) ? filename : null;
    }

    async remove(propertyId: string, imageId: string, organizationId: string) {
        const property = await this.findProperty(propertyId, organizationId);
        if (!property)
            return null;
        const image = await this.prisma.$transaction(async (tx) => {
            await lockProperty(tx, propertyId);
            const found = await tx.property_images.findFirst({
                where: { id: imageId, property_id: propertyId },
            });
            if (!found)
                return null;
            await tx.property_images.delete({ where: { id: imageId } });
            await renumber(tx, propertyId, found.image_url.endsWith('.pdf'));
            return found;
        });
        if (!image)
            return null;
        await unlink(join(UPLOAD_DIR, basename(image.image_url))).catch(() => {});
        return image;
    }
}

type Tx = Prisma.TransactionClient;

async function lockProperty(tx: Tx, propertyId: string) {
    await tx.$queryRaw`SELECT id FROM properties WHERE id = ${propertyId}::uuid FOR UPDATE`;
}

async function renumber(tx: Tx, propertyId: string, pdfs: boolean) {
    const images = await tx.property_images.findMany({
        where: { property_id: propertyId, ...(pdfs ? ONLY_PDFS : ONLY_PHOTOS) },
        orderBy: [{ display_order: 'asc' }, { created_at: 'asc' }],
    });
    for (let index = 0; index < images.length; index++)
        await tx.property_images.update({ where: { id: images[index].id }, data: { display_order: index } });
}
