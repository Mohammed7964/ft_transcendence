import { BadRequestException, Injectable, PayloadTooLargeException } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { mkdir, unlink, writeFile } from 'fs/promises';
import { basename, join } from 'path';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

// Files are saved on the backend's disk, in <backend folder>/uploads/properties/.
export const UPLOAD_DIR = join(process.cwd(), 'uploads', 'properties');
export const MAX_IMAGE_SIZE = 5 * 1024 * 1024; // 5 MB
export const MAX_PDF_SIZE = 10 * 1024 * 1024; // 10 MB (brochure / floor plan)
export const MAX_IMAGES_PER_PROPERTY = 10;
export const MAX_PDFS_PER_PROPERTY = 3;
// Only names we generated ourselves: <uuid>.<jpg|png|webp|pdf>. Blocks "../../etc/passwd" tricks.
export const SAFE_FILENAME = /^[0-9a-f-]{36}\.(jpg|png|webp|pdf)$/;

// PDFs are saved in the same table as photos (property_images), so no schema change.
// The file name we generate tells the type: "<uuid>.pdf" = a document, else a photo.
// These Prisma filters keep the two apart (cover, photo count, order...).
export const ONLY_PDFS = { image_url: { endsWith: '.pdf' } };
export const ONLY_PHOTOS = { NOT: ONLY_PDFS };

// The part of the Multer file object we use. Multer keeps the upload in memory (buffer).
export interface UploadedImageFile {
    originalname: string;
    mimetype: string;
    size: number;
    buffer: Buffer;
}

// Find the real file type from the first bytes of the file ("magic numbers").
// The file name and the mimetype come from the browser and can lie; the bytes can't.
export function detectFileType(buffer: Buffer): 'jpg' | 'png' | 'webp' | 'pdf' | null {
    const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff)
        return 'jpg';
    if (buffer.length >= 8 && buffer.subarray(0, 8).equals(PNG_SIGNATURE))
        return 'png';
    // WEBP = "RIFF" + 4 bytes of size + "WEBP"
    if (buffer.length >= 12 && buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP')
        return 'webp';
    // PDF = starts with "%PDF-"
    if (buffer.length >= 5 && buffer.toString('ascii', 0, 5) === '%PDF-')
        return 'pdf';
    return null;
}

@Injectable()
export class PropertyImagesService {
    constructor(private prisma: PrismaService) {}

    // Same organization check as everywhere: null = "not yours or does not exist" -> 404.
    private findProperty(propertyId: string, organizationId: string) {
        return this.prisma.properties.findFirst({
            where: { id: propertyId, organization_id: organizationId },
            select: { id: true },
        });
    }

    // Returns the new image row, or null if the property is not in this organization.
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
        // Multer already stops at 10 MB; photos have a smaller limit (5 MB)
        if (file.size > (isPdf ? MAX_PDF_SIZE : MAX_IMAGE_SIZE))
            throw new PayloadTooLargeException(isPdf ? 'A PDF must be 10 MB max' : 'A photo must be 5 MB max');
        // Random name: never use the user's file name on disk.
        const filename = `${randomUUID()}.${extension}`;
        await mkdir(UPLOAD_DIR, { recursive: true });
        await writeFile(join(UPLOAD_DIR, filename), file.buffer);
        try {
            // One transaction = count + insert happen "together".
            // lockProperty() makes a 2nd upload (or delete) of the SAME property wait
            // until this one is finished, so two uploads at the same time can't both
            // see "9 photos" and end with 11, and two photos never get the same order.
            return await this.prisma.$transaction(async (tx) => {
                await lockProperty(tx, propertyId);
                // Photos and PDFs are counted (and ordered) separately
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
                        // Only the file name is saved. The file is read back through the
                        // protected route GET /properties/:propertyId/images/:imageId/file.
                        image_url: filename,
                        display_order: count, // 0 for the first photo = the cover (PDFs have their own 0, 1, 2)
                    },
                });
            });
        } catch (error) {
            // Limit reached or DB failed: don't keep an orphan file on disk
            await unlink(join(UPLOAD_DIR, filename)).catch(() => {});
            throw error;
        }
    }

    // Returns the file name on disk of one image, or null (-> 404) when:
    // the property is not in this organization, the image is not in this property,
    // or the stored name is not one we generated.
    // The path is NEVER built from the URL: we only use the name saved in the DB.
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
        // basename(): old rows saved "/properties/images/file/<name>", new rows save "<name>".
        const filename = basename(image.image_url);
        return SAFE_FILENAME.test(filename) ? filename : null;
    }

    // Returns the deleted image row, or null if the property or the image is not found.
    async remove(propertyId: string, imageId: string, organizationId: string) {
        const property = await this.findProperty(propertyId, organizationId);
        if (!property)
            return null;
        // Same lock as upload(): delete + renumber can't mix with an upload running at the same time
        const image = await this.prisma.$transaction(async (tx) => {
            await lockProperty(tx, propertyId);
            // property_id in the where: an image id from another property (or agency) is not found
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
        // basename() keeps only the file name part, so the path always stays inside UPLOAD_DIR
        await unlink(join(UPLOAD_DIR, basename(image.image_url))).catch(() => {}); // already gone = fine
        return image;
    }
}

// The Prisma client given inside $transaction(async (tx) => ...)
type Tx = Prisma.TransactionClient;

// Lock the property row until the end of the transaction (SQL "SELECT ... FOR UPDATE").
// Another transaction that wants the same lock waits; other properties are not blocked.
async function lockProperty(tx: Tx, propertyId: string) {
    await tx.$queryRaw`SELECT id FROM properties WHERE id = ${propertyId}::uuid FOR UPDATE`;
}

// After a delete, give the photos (or the PDFs) the orders 0, 1, 2... again,
// so there is always a photo with display_order 0 (the cover).
async function renumber(tx: Tx, propertyId: string, pdfs: boolean) {
    const images = await tx.property_images.findMany({
        where: { property_id: propertyId, ...(pdfs ? ONLY_PDFS : ONLY_PHOTOS) },
        orderBy: [{ display_order: 'asc' }, { created_at: 'asc' }],
    });
    for (let index = 0; index < images.length; index++)
        await tx.property_images.update({ where: { id: images[index].id }, data: { display_order: index } });
}
