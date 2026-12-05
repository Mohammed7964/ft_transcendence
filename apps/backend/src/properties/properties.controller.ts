import { Controller, Get, UseGuards, Req, Res, NotFoundException, Param, ParseUUIDPipe, Post, Body, Query, Patch, Delete, UseInterceptors, UploadedFile, UseFilters } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { ASSISTANT_ROLE, ROLES, TEAM_ROLES } from '../decorator/roles.decorator';
import { AuthenticationGuard } from '../guards/authentication.guard';
import { PropertiesService } from './properties.service';
import { CreatePropertyDto } from './dto/create-property.dto';
import { UpdatePropertyDto } from './dto/update-property.dto';
import { QueryPropertyDto } from './dto/query-property.dto';
import { AuthorizationGuard } from '../guards/authorization.guard';
import { PropertyImagesService, MAX_PDF_SIZE, UPLOAD_DIR } from './property-images.service';
import type { UploadedImageFile } from './property-images.service';
import { UploadErrorFilter } from './upload-error.filter';


@Controller('properties')
export class PropertiesController {
      constructor (private properties: PropertiesService, private images: PropertyImagesService) {}
    @Get('')
    @ROLES(...TEAM_ROLES, ASSISTANT_ROLE, ['whatsapp', 'preview'])
    @UseGuards(AuthenticationGuard, AuthorizationGuard)

    async getAll(@Query() query: QueryPropertyDto, @Req() req: any){
        if (req.user.role === ASSISTANT_ROLE) {
            const listings = await this.properties.findAll(req.user.organizationId, { ...query, status: 'available' });
            return listings.map(({ id, title, city, price, bedrooms, property_type, status }) =>
                ({ id, title, city, price, bedrooms, property_type, status }));
        }
        return this.properties.findAll(req.user.organizationId, query);
    }

    // GET /properties/cities -> ["Agadir", "Rabat"]: the cities of MY agency, for the list filter.
    // It MUST be declared before @Get(':propertyId'): Nest tries the routes in order,
    // and ':propertyId' would catch "cities" (then ParseUUIDPipe answers 400).
    @Get('cities')
    @UseGuards(AuthenticationGuard, AuthorizationGuard)
    async getCities(@Req() req: any){
        return this.properties.findCities(req.user.organizationId);
    }

    @Get(':propertyId')
    @ROLES(...TEAM_ROLES, ASSISTANT_ROLE, ['whatsapp', 'preview'])
    @UseGuards(AuthenticationGuard, AuthorizationGuard)
    async getOne(@Param('propertyId', ParseUUIDPipe) id: string, @Req() req: any){
        const property = await this.properties.findOne(id, req.user.organizationId);
        if (!property || (req.user.role === ASSISTANT_ROLE && property.status !== 'available'))
            throw new NotFoundException('Property not found');
        if (req.user.role === ASSISTANT_ROLE) {
            return { id: property.id, organization_id: property.organization_id, status: property.status,
                title: property.title, property_images: property.property_images.filter(img => !img.image_url.endsWith('.pdf')) };
        }
        return property;
    }

    @Post('')
    @UseGuards(AuthenticationGuard, AuthorizationGuard)
    @ROLES('owner', 'moderator')
    async create(@Body() dto: CreatePropertyDto, @Req() req: any){
        return this.properties.create(dto, req.user.organizationId);
    }
    
    @Patch(':propertyId')
    @UseGuards(AuthenticationGuard, AuthorizationGuard)
    @ROLES('owner', 'moderator')
    async update(@Param('propertyId', ParseUUIDPipe) id:string, @Body() dto: UpdatePropertyDto, @Req() req: any){
        const property = await this.properties.update(dto, id, req.user.organizationId);
        if (!property)
            throw new NotFoundException('Property not found');
        return property;
    }

    @Delete(':propertyId')
    @UseGuards(AuthenticationGuard, AuthorizationGuard)
    @ROLES('owner', 'moderator')
    async archive(@Param('propertyId', ParseUUIDPipe) id: string, @Req() req: any){
        const property = await this.properties.archive(id, req.user.organizationId);
        if (!property)
            throw new NotFoundException('Property not found');
        return property;
    }

    // ---------- Images ----------

    // Upload ONE file (a photo or a PDF): multipart/form-data with the field "file".
    // Guards run before the interceptor, so Multer never reads a file from a staff or anonymous user.
    // limits.fileSize: Multer stops at 10 MB (the PDF limit) and Nest answers 413 "File too large".
    // The service then checks the real type (magic bytes) and the 5 MB limit for photos.
    @Post(':propertyId/images')
    @UseGuards(AuthenticationGuard, AuthorizationGuard)
    @ROLES('owner', 'moderator')
    @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_PDF_SIZE, files: 1 } }))
    @UseFilters(UploadErrorFilter) // a bad multipart form (wrong field name...) -> 400, not 500
    async uploadImage(@Param('propertyId', ParseUUIDPipe) id: string, @UploadedFile() file: UploadedImageFile | undefined, @Req() req: any){
        const image = await this.images.upload(id, req.user.organizationId, file);
        if (!image)
            throw new NotFoundException('Property not found');
        return image;
    }

    @Delete(':propertyId/images/:imageId')
    @UseGuards(AuthenticationGuard, AuthorizationGuard)
    @ROLES('owner', 'moderator')
    async deleteImage(@Param('propertyId', ParseUUIDPipe) id: string, @Param('imageId', ParseUUIDPipe) imageId: string, @Req() req: any){
        const image = await this.images.remove(id, imageId, req.user.organizationId);
        if (!image)
            throw new NotFoundException('Image not found');
        return image;
    }

    // Sends the file itself (photo or PDF), only to a logged-in user of the SAME agency.
    // Before, this route was public; now another agency (or someone without a token)
    // can't open a photo even if they know its URL (IDOR protection).
    // The frontend loads it with apiFetch (Bearer token) and shows it as a blob (SecureImage).
    @Get(':propertyId/images/:imageId/file')
    @ROLES(...TEAM_ROLES, ASSISTANT_ROLE)
    @UseGuards(AuthenticationGuard, AuthorizationGuard)
    async serveImage(@Param('propertyId', ParseUUIDPipe) id: string, @Param('imageId', ParseUUIDPipe) imageId: string, @Req() req: any, @Res() res: Response){
        // The file name comes from the DB, never from the URL (no "../" path tricks)
        const filename = req.user.role === ASSISTANT_ROLE
            ? await this.images.findAvailablePhoto(id, imageId, req.user.organizationId)
            : await this.images.findFileName(id, imageId, req.user.organizationId);
        if (!filename)
            throw new NotFoundException('Image not found');
        res.setHeader('X-Content-Type-Options', 'nosniff'); // browser must trust our Content-Type
        res.setHeader('Cache-Control', 'private, no-store'); // private file: no shared/proxy cache
        // A PDF is a download, never a page shown on the API's own address
        if (filename.endsWith('.pdf'))
            res.setHeader('Content-Disposition', 'attachment; filename="document.pdf"');
        res.sendFile(filename, { root: UPLOAD_DIR }, (err) => {
            if (err && !res.headersSent)
                res.status(404).json({ statusCode: 404, message: 'Image not found' });
        });
    }
}
