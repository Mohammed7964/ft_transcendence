import { Controller, Get, UseGuards, Req, Res, NotFoundException, Param, ParseUUIDPipe, Post, Body, Query, Patch, Delete, UseInterceptors, UploadedFile } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { AuthenticationGuard } from '../guards/authentication.guard';
import { PropertiesService } from './properties.service';
import { CreatePropertyDto } from './dto/create-property.dto';
import { UpdatePropertyDto } from './dto/update-property.dto';
import { QueryPropertyDto } from './dto/query-property.dto';
import { AuthorizationGuard } from '../guards/authorization.guard';
import { ROLES } from '../decorator/roles.decorator';
import { PropertyImagesService, MAX_IMAGE_SIZE, SAFE_FILENAME, UPLOAD_DIR } from './property-images.service';
import type { UploadedImageFile } from './property-images.service';


@Controller('properties')
export class PropertiesController {
      constructor (private properties: PropertiesService, private images: PropertyImagesService) {}
    @Get('')
    @UseGuards(AuthenticationGuard)

    async getAll(@Query() query: QueryPropertyDto, @Req() req: any){
        return this.properties.findAll(req.user.organizationId, query);
    }

    // GET /properties/cities -> ["Agadir", "Rabat"]: the cities of MY agency, for the list filter.
    // It MUST be declared before @Get(':propertyId'): Nest tries the routes in order,
    // and ':propertyId' would catch "cities" (then ParseUUIDPipe answers 400).
    @Get('cities')
    @UseGuards(AuthenticationGuard)
    async getCities(@Req() req: any){
        return this.properties.findCities(req.user.organizationId);
    }

    @Get(':propertyId')
    @UseGuards(AuthenticationGuard)
    async getOne(@Param('propertyId', ParseUUIDPipe) id: string, @Req() req: any){
        const property = await this.properties.findOne(id, req.user.organizationId);
        if (!property)
            throw new NotFoundException('Property not found');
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

    // Upload ONE image: multipart/form-data with the field "file".
    // Guards run before the interceptor, so Multer never reads a file from a staff or anonymous user.
    // limits.fileSize: Multer stops at 5 MB and Nest answers 413 "File too large".
    @Post(':propertyId/images')
    @UseGuards(AuthenticationGuard, AuthorizationGuard)
    @ROLES('owner', 'moderator')
    @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_IMAGE_SIZE, files: 1 } }))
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

    // Sends the image file itself. No guard: an <img src="..."> tag cannot send
    // our Bearer token. The file names are random UUIDs (impossible to guess),
    // and SAFE_FILENAME only accepts names we generated (no "../" path tricks).
    @Get('images/file/:filename')
    serveImage(@Param('filename') filename: string, @Res() res: Response){
        if (!SAFE_FILENAME.test(filename))
            throw new NotFoundException('Image not found');
        res.setHeader('X-Content-Type-Options', 'nosniff'); // browser must trust our Content-Type
        res.sendFile(filename, { root: UPLOAD_DIR }, (err) => {
            if (err && !res.headersSent)
                res.status(404).json({ statusCode: 404, message: 'Image not found' });
        });
    }
}
