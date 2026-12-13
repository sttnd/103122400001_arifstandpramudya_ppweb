import { ConflictException, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import * as bcrypt from 'bcrypt';
import type { Mock } from 'vitest';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuthService } from './auth.service.js';

describe('AuthService', () => {
  let service: AuthService;
  let prisma: { user: { findUnique: Mock; create: Mock } };
  let jwtService: { sign: Mock };

  beforeEach(async () => {
    prisma = { user: { findUnique: vi.fn(), create: vi.fn() } };
    jwtService = { sign: vi.fn().mockReturnValue('signed-token') };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: PrismaService, useValue: prisma },
        { provide: JwtService, useValue: jwtService },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
  });

  describe('register', () => {
    it('melempar ConflictException saat email sudah terpakai', async () => {
      prisma.user.findUnique.mockResolvedValue({ id: '1' });

      await expect(
        service.register({
          email: 'taken@example.com',
          password: 'password123',
        }),
      ).rejects.toThrow(ConflictException);
      expect(prisma.user.create).not.toHaveBeenCalled();
    });

    it('meng-hash password & mengembalikan token untuk user baru', async () => {
      prisma.user.findUnique.mockResolvedValue(null);
      prisma.user.create.mockImplementation(({ data }) =>
        Promise.resolve({
          id: '1',
          email: data.email,
          passwordHash: data.passwordHash,
        }),
      );

      const result = await service.register({
        email: 'new@example.com',
        password: 'password123',
      });

      const createCall = prisma.user.create.mock.calls[0][0] as {
        data: { email: string; passwordHash: string };
      };
      expect(createCall.data.email).toBe('new@example.com');
      expect(createCall.data.passwordHash).not.toBe('password123');
      expect(
        await bcrypt.compare('password123', createCall.data.passwordHash),
      ).toBe(true);
      expect(jwtService.sign).toHaveBeenCalledWith({
        sub: '1',
        email: 'new@example.com',
      });
      expect(result).toEqual({
        accessToken: 'signed-token',
        user: { id: '1', email: 'new@example.com' },
      });
    });
  });

  describe('login', () => {
    it('melempar UnauthorizedException jika email tidak ditemukan', async () => {
      prisma.user.findUnique.mockResolvedValue(null);

      await expect(
        service.login({
          email: 'missing@example.com',
          password: 'password123',
        }),
      ).rejects.toThrow(UnauthorizedException);
      expect(jwtService.sign).not.toHaveBeenCalled();
    });

    it('melempar UnauthorizedException jika password salah', async () => {
      const passwordHash = await bcrypt.hash('correct-password', 10);
      prisma.user.findUnique.mockResolvedValue({
        id: '1',
        email: 'user@example.com',
        passwordHash,
      });

      await expect(
        service.login({
          email: 'user@example.com',
          password: 'wrong-password',
        }),
      ).rejects.toThrow(UnauthorizedException);
      expect(jwtService.sign).not.toHaveBeenCalled();
    });

    it('mengembalikan token dan data user jika kredensial benar', async () => {
      const passwordHash = await bcrypt.hash('correct-password', 10);
      prisma.user.findUnique.mockResolvedValue({
        id: '1',
        email: 'user@example.com',
        passwordHash,
      });

      const result = await service.login({
        email: 'user@example.com',
        password: 'correct-password',
      });

      expect(jwtService.sign).toHaveBeenCalledWith({
        sub: '1',
        email: 'user@example.com',
      });
      expect(result).toEqual({
        accessToken: 'signed-token',
        user: { id: '1', email: 'user@example.com' },
      });
    });
  });
});
