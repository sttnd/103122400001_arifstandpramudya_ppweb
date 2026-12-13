import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { Prisma } from '@prisma/client';
import type { Mock } from 'vitest';
import { PrismaService } from '../prisma/prisma.service.js';
import { ProductsService } from './products.service.js';

function prismaError(code: string) {
  return new Prisma.PrismaClientKnownRequestError('mock error', {
    code,
    clientVersion: 'test',
  });
}

const dto = {
  name: 'Teh Botol',
  sku: 'TB-001',
  price: 5000,
  stock: 3,
  categoryId: '11111111-1111-4111-8111-111111111111',
};

describe('ProductsService', () => {
  let service: ProductsService;
  let prisma: {
    product: {
      findMany: Mock;
      findUnique: Mock;
      create: Mock;
      update: Mock;
      delete: Mock;
      fields: { minStock: unknown };
    };
  };

  // Penanda palsu untuk kolom minStock (pada Prisma asli: FieldRef)
  const minStockRef = { fieldRef: 'minStock' };

  beforeEach(async () => {
    prisma = {
      product: {
        findMany: vi.fn(),
        findUnique: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
        delete: vi.fn(),
        fields: { minStock: minStockRef },
      },
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ProductsService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();

    service = module.get<ProductsService>(ProductsService);
  });

  describe('findAll', () => {
    it('mengembalikan produk dengan pagination default (skip=0, take=20)', async () => {
      const expected = [{ id: '1', name: 'Teh Botol' }];
      prisma.product.findMany.mockResolvedValue(expected);

      const result = await service.findAll({});

      expect(result).toEqual(expected);
      expect(prisma.product.findMany).toHaveBeenCalledWith({
        where: {
          categoryId: undefined,
          name: undefined,
          stock: undefined,
        },
        include: { category: true },
        orderBy: { createdAt: 'desc' },
        skip: 0,
        take: 20,
      });
    });

    it('meneruskan filter categoryId dan parameter pagination ke Prisma', async () => {
      prisma.product.findMany.mockResolvedValue([]);

      await service.findAll({ categoryId: dto.categoryId, skip: 10, take: 5 });

      expect(prisma.product.findMany).toHaveBeenCalledWith({
        where: {
          categoryId: dto.categoryId,
          name: undefined,
          stock: undefined,
        },
        include: { category: true },
        orderBy: { createdAt: 'desc' },
        skip: 10,
        take: 5,
      });
    });

    it('meneruskan pencarian nama dengan mode insensitive', async () => {
      prisma.product.findMany.mockResolvedValue([]);

      await service.findAll({ search: 'teh' });

      expect(prisma.product.findMany).toHaveBeenCalledWith({
        where: {
          categoryId: undefined,
          name: { contains: 'teh', mode: 'insensitive' },
          stock: undefined,
        },
        include: { category: true },
        orderBy: { createdAt: 'desc' },
        skip: 0,
        take: 20,
      });
    });

    it('menyaring lowStock di database memakai field reference minStock', async () => {
      prisma.product.findMany.mockResolvedValue([]);

      await service.findAll({ lowStock: true });

      expect(prisma.product.findMany).toHaveBeenCalledWith({
        where: {
          categoryId: undefined,
          name: undefined,
          stock: { lte: minStockRef },
        },
        include: { category: true },
        orderBy: { createdAt: 'desc' },
        skip: 0,
        take: 20,
      });
    });
  });

  describe('findOne', () => {
    it('mengembalikan produk beserta kategori jika ditemukan', async () => {
      const expected = { id: '1', name: 'Teh Botol' };
      prisma.product.findUnique.mockResolvedValue(expected);

      const result = await service.findOne('1');

      expect(result).toEqual(expected);
      expect(prisma.product.findUnique).toHaveBeenCalledWith({
        where: { id: '1' },
        include: { category: true },
      });
    });

    it('melempar NotFoundException jika produk tidak ditemukan', async () => {
      prisma.product.findUnique.mockResolvedValue(null);

      await expect(service.findOne('tidak-ada')).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('create', () => {
    it('membuat dan mengembalikan produk baru', async () => {
      const created = { id: '1', ...dto, category: { id: dto.categoryId } };
      prisma.product.create.mockResolvedValue(created);

      const result = await service.create(dto);

      expect(result).toEqual(created);
      expect(prisma.product.create).toHaveBeenCalledWith({
        data: dto,
        include: { category: true },
      });
    });

    it('melempar ConflictException saat SKU sudah ada (P2002)', async () => {
      prisma.product.create.mockRejectedValue(prismaError('P2002'));

      await expect(service.create(dto)).rejects.toThrow(ConflictException);
    });

    it('melempar BadRequestException saat kategori tidak ada (P2003)', async () => {
      prisma.product.create.mockRejectedValue(prismaError('P2003'));

      await expect(service.create(dto)).rejects.toThrow(BadRequestException);
    });
  });

  describe('update', () => {
    it('memperbarui dan mengembalikan produk', async () => {
      const updated = { id: '1', ...dto, stock: 50 };
      prisma.product.update.mockResolvedValue(updated);

      const result = await service.update('1', { stock: 50 });

      expect(result).toEqual(updated);
      expect(prisma.product.update).toHaveBeenCalledWith({
        where: { id: '1' },
        data: { stock: 50 },
        include: { category: true },
      });
    });

    it('melempar NotFoundException saat produk tidak ditemukan (P2025)', async () => {
      prisma.product.update.mockRejectedValue(prismaError('P2025'));

      await expect(service.update('tidak-ada', { stock: 50 })).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('remove', () => {
    it('menghapus produk berdasarkan id', async () => {
      prisma.product.delete.mockResolvedValue({ id: '1' });

      await service.remove('1');

      expect(prisma.product.delete).toHaveBeenCalledWith({
        where: { id: '1' },
      });
    });

    it('melempar NotFoundException saat produk tidak ditemukan (P2025)', async () => {
      prisma.product.delete.mockRejectedValue(prismaError('P2025'));

      await expect(service.remove('tidak-ada')).rejects.toThrow(
        NotFoundException,
      );
    });
  });
});
