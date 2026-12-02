import { BadRequestException, Injectable } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { mkdir, unlink, writeFile } from 'fs/promises';
import { basename, join } from 'path';
import { PrismaService } from '../prisma/prisma.service';

// Files are saved on the backend's disk, in <backend folder>/uploads/properties/.
export const UPLOAD_DIR = join(process.cwd(), 'uploads', 'properties');
export const MAX_IMAGE_SIZE = 5 * 1024 * 1024; // 5 MB
export const MAX_IMAGES_PER_PROPERTY = 10;
// Only names we generated ourselves: <uuid>.<jpg|png|webp>. Blocks "../../etc/passwd" tricks.
export const SAFE_FILENAME = /^[0-9a-f-]{36}\.(jpg|png|webp)$/;

// The part of the Multer file object we use. Multer keeps the upload in memory (buffer).
export interface UploadedImageFile {
    originalname: string;
    mimetype: string;
    size: number;
    buffer: Buffer;
}

// Find the real image type from the first bytes of the file ("magic numbers").
// The file name and the mimetype come from the browser and can lie; the bytes can't.
export function detectImageType(buffer: Buffer): 'jpg' | 'png' | 'webp' | null {
    const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff)
        return 'jpg';
    if (buffer.length >= 8 && buffer.subarray(0, 8).equals(PNG_SIGNATURE))
        return 'png';
    // WEBP = "RIFF" + 4 bytes of size + "WEBP"
    if (buffer.length >= 12 && buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP')
        return 'webp';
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
        const extension = detectImageType(file.buffer);
        if (!extension)
            throw new BadRequestException('file must be a JPG, PNG or WEBP image');
        const count = await this.prisma.property_images.count({ where: { property_id: propertyId } });
        if (count >= MAX_IMAGES_PER_PROPERTY)
            throw new BadRequestException(`A property can have at most ${MAX_IMAGES_PER_PROPERTY} images`);

        // Random name: never use the user's file name on disk.
        const filename = `${randomUUID()}.${extension}`;
        await mkdir(UPLOAD_DIR, { recursive: true });
        await writeFile(join(UPLOAD_DIR, filename), file.buffer);
        try {
            return await this.prisma.property_images.create({
                data: {
                    property_id: propertyId,
                    // Only the file name is saved. The file is read back through the
                    // protected route GET /properties/:propertyId/images/:imageId/file.
                    image_url: filename,
                    display_order: count, // 0 for the first image = the cover
                },
            });
        } catch (error) {
            await unlink(join(UPLOAD_DIR, filename)).catch(() => {}); // DB failed: don't keep an orphan file
            throw error;
        }
    }

    // Returns the file name on disk of one image, or null (-> 404) when:
    // the property is not in this organization, the image is not in this property,
    // or the stored name is not one we generated.
    // The path is NEVER built from the URL: we only use the name saved in the DB.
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
        // property_id in the where: an image id from another property (or agency) is not found
        const image = await this.prisma.property_images.findFirst({
            where: { id: imageId, property_id: propertyId },
        });
        if (!image)
            return null;
        await this.prisma.property_images.delete({ where: { id: imageId } });
        await this.renumber(propertyId);
        // basename() keeps only the file name part, so the path always stays inside UPLOAD_DIR
        await unlink(join(UPLOAD_DIR, basename(image.image_url))).catch(() => {}); // already gone = fine
        return image;
    }

    // After a delete, give the images the orders 0, 1, 2... again,
    // so there is always an image with display_order 0 (the cover).
    private async renumber(propertyId: string) {
        const images = await this.prisma.property_images.findMany({
            where: { property_id: propertyId },
            orderBy: [{ display_order: 'asc' }, { created_at: 'asc' }],
        });
        await this.prisma.$transaction(
            images.map((image, index) =>
                this.prisma.property_images.update({
                    where: { id: image.id },
                    data: { display_order: index },
                }),
            ),
        );
    }
}
