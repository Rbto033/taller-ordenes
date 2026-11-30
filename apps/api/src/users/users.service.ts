import { ConflictException, Injectable } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SignupDto } from '../auth/dto/signup.dto.js';
import { PasswordService } from './password.service.js';

const publicUserSelect = {
  id: true,
  email: true,
  name: true,
  role: true,
} as const;
@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordService,
  ) {}

  async create(
    dto: SignupDto,
    db: Pick<Prisma.TransactionClient, 'user'> = this.prisma,
  ) {
    const passwordHash = await this.passwords.hash(dto.password);
    try {
      return await db.user.create({
        data: { email: dto.email, name: dto.name ?? null, passwordHash },
        select: publicUserSelect,
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException('El correo ya está registrado.');
      }
      throw error;
    }
  }

  findForLogin(email: string) {
    return this.prisma.user.findUnique({
      where: { email },
      select: { id: true, email: true, role: true, passwordHash: true },
    });
  }

  findPublicById(id: string) {
    return this.prisma.user.findUnique({
      where: { id },
      select: publicUserSelect,
    });
  }
}
