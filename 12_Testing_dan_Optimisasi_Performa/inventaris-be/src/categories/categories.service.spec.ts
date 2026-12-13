import { ConflictException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { Prisma } from '@prisma/client';
import type { Mock } from 'vitest';
import { PrismaService } from '../prisma/prisma.service.js';
import { CategoriesService } from './categories.service.js';

// Membuat error Prisma "sungguhan" dengan kode tertentu (mis. P2002, P2025)
function prismaError(code: string) {
  return new Prisma.PrismaClientKnownRequestError('mock error', {
    code,
    clientVersion: 'test',
  });
}

describe('CategoriesService', () => {
  let service: CategoriesService;
  let prisma: {
    category: {
      findMany: Mock;
      findUnique: Mock;
      create: Mock;
      update: Mock;
      delete: Mock;
    };
    product: { count: Mock };
  };

  beforeEach(async () => {
    // Arrange (bersama): Prisma palsu, semua method jadi vi.fn()
    prisma = {
      category: {
        findMany: vi.fn(),
        findUnique: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
        delete: vi.fn(),
      },
      product: { count: vi.fn() },
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CategoriesService,
        { provide: PrismaService, useValue: prisma }, // <- override DI
      ],
    }).compile();

    service = module.get<CategoriesService>(CategoriesService);
  });

  describe('findAll', () => {
    it('mengembalikan daftar kategori urut nama beserta jumlah produk', async () => {
      const expected = [
        { id: '1', name: 'Makanan', _count: { products: 2 } },
        { id: '2', name: 'Minuman', _count: { products: 5 } },
      ];
      prisma.category.findMany.mockResolvedValue(expected);

      const result = await service.findAll();

      expect(result).toEqual(expected);
      expect(prisma.category.findMany).toHaveBeenCalledWith({
        orderBy: { name: 'asc' },
        include: { _count: { select: { products: true } } },
      });
    });
  });

  describe('findOne', () => {
    it('mengembalikan kategori jika ditemukan', async () => {
      const expected = { id: '1', name: 'Minuman' };
      prisma.category.findUnique.mockResolvedValue(expected);

      const result = await service.findOne('1');

      expect(result).toEqual(expected);
      expect(prisma.category.findUnique).toHaveBeenCalledWith({
        where: { id: '1' },
      });
    });

    it('melempar NotFoundException jika kategori tidak ditemukan', async () => {
      prisma.category.findUnique.mockResolvedValue(null);

      await expect(service.findOne('tidak-ada')).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('create', () => {
    it('membuat dan mengembalikan kategori baru', async () => {
      const created = { id: '1', name: 'Minuman' };
      prisma.category.create.mockResolvedValue(created);

      const result = await service.create({ name: 'Minuman' });

      expect(result).toEqual(created);
      expect(prisma.category.create).toHaveBeenCalledWith({
        data: { name: 'Minuman' },
      });
    });

    it('melempar ConflictException saat nama kategori sudah ada (P2002)', async () => {
      prisma.category.create.mockRejectedValue(prismaError('P2002'));

      await expect(service.create({ name: 'Minuman' })).rejects.toThrow(
        ConflictException,
      );
    });
  });

  describe('update', () => {
    it('memperbarui dan mengembalikan kategori', async () => {
      const updated = { id: '1', name: 'Snack' };
      prisma.category.update.mockResolvedValue(updated);

      const result = await service.update('1', { name: 'Snack' });

      expect(result).toEqual(updated);
      expect(prisma.category.update).toHaveBeenCalledWith({
        where: { id: '1' },
        data: { name: 'Snack' },
      });
    });

    it('melempar NotFoundException jika kategori tidak ditemukan (P2025)', async () => {
      prisma.category.update.mockRejectedValue(prismaError('P2025'));

      await expect(
        service.update('tidak-ada', { name: 'Snack' }),
      ).rejects.toThrow(NotFoundException);
    });

    it('melempar ConflictException jika nama baru sudah dipakai (P2002)', async () => {
      prisma.category.update.mockRejectedValue(prismaError('P2002'));

      await expect(service.update('1', { name: 'Minuman' })).rejects.toThrow(
        ConflictException,
      );
    });
  });

  describe('remove', () => {
    it('menghapus kategori jika tidak dipakai produk', async () => {
      prisma.product.count.mockResolvedValue(0);
      prisma.category.delete.mockResolvedValue({ id: '1', name: 'Minuman' });

      await service.remove('1');

      expect(prisma.product.count).toHaveBeenCalledWith({
        where: { categoryId: '1' },
      });
      expect(prisma.category.delete).toHaveBeenCalledWith({
        where: { id: '1' },
      });
    });

    it('melempar ConflictException dan tidak menghapus jika masih dipakai produk', async () => {
      prisma.product.count.mockResolvedValue(3);

      await expect(service.remove('1')).rejects.toThrow(ConflictException);
      expect(prisma.category.delete).not.toHaveBeenCalled();
    });

    it('melempar NotFoundException jika kategori tidak ditemukan (P2025)', async () => {
      prisma.product.count.mockResolvedValue(0);
      prisma.category.delete.mockRejectedValue(prismaError('P2025'));

      await expect(service.remove('tidak-ada')).rejects.toThrow(
        NotFoundException,
      );
    });
  });
});
