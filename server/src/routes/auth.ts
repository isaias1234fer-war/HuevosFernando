import { Router, Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import prisma from '../prisma';
import { authMiddleware, AuthRequest, requireAdmin } from '../middleware/auth';

const JWT_SECRET = process.env.JWT_SECRET || 's3cr3t-huevos-don-lucho-2024';

export const authRouter = Router();

// Registro público de usuario con rol 'cliente'
authRouter.post('/register', async (req: Request, res: Response) => {
  try {
    const { nombre, email, password, telefono, direccion } = req.body;

    if (!nombre || !email || !password) {
      return res.status(400).json({ error: 'Nombre, correo electrónico y contraseña son obligatorios' });
    }

    const emailNorm = String(email).trim().toLowerCase();
    const existing = await prisma.usuario.findUnique({
      where: { email: emailNorm },
    });

    if (existing) {
      return res.status(400).json({ error: 'Ya existe una cuenta con este correo electrónico' });
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    const usuario = await prisma.usuario.create({
      data: {
        nombre: String(nombre).trim(),
        email: emailNorm,
        password: hashedPassword,
        telefono: telefono ? String(telefono).trim() : null,
        direccion: direccion ? String(direccion).trim() : null,
        rol: 'cliente',
      },
    });

    const token = jwt.sign(
      {
        userId: usuario.id,
        role: usuario.rol,
        name: usuario.nombre,
        email: usuario.email,
      },
      JWT_SECRET,
      { expiresIn: '7d' }
    );

    res.cookie('token', token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax',
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });

    res.status(201).json({
      message: 'Registro exitoso',
      token,
      user: {
        id: usuario.id,
        nombre: usuario.nombre,
        email: usuario.email,
        telefono: usuario.telefono,
        direccion: usuario.direccion,
        rol: usuario.rol,
      },
    });
  } catch (error: any) {
    console.error('Error en registro:', error);
    res.status(500).json({ error: error.message || 'Error al registrar usuario' });
  }
});

// Login unificado contra tabla Usuario en PostgreSQL (ADMIN, OPERADOR y clientes)
authRouter.post('/login', async (req: Request, res: Response) => {
  try {
    const { username, email, password } = req.body;
    const loginIdentifier = (username || email || '').trim();

    if (!loginIdentifier || !password) {
      return res.status(400).json({ error: 'Usuario o correo y contraseña requeridos' });
    }

    const usuario = await prisma.usuario.findFirst({
      where: {
        OR: [
          { email: loginIdentifier.toLowerCase() },
          { nombre: { equals: loginIdentifier, mode: 'insensitive' } },
        ],
      },
    });

    if (!usuario) {
      return res.status(401).json({ error: 'Credenciales inválidas' });
    }

    const valid = await bcrypt.compare(password, usuario.password);
    if (!valid) {
      return res.status(401).json({ error: 'Credenciales inválidas' });
    }

    const token = jwt.sign(
      {
        userId: usuario.id,
        role: usuario.rol,
        name: usuario.nombre,
        email: usuario.email,
      },
      JWT_SECRET,
      { expiresIn: '7d' }
    );

    res.cookie('token', token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax',
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });

    res.json({
      message: 'Login exitoso',
      token,
      user: {
        id: usuario.id,
        nombre: usuario.nombre,
        email: usuario.email,
        telefono: usuario.telefono,
        direccion: usuario.direccion,
        rol: usuario.rol,
      },
    });
  } catch (error: any) {
    console.error('Error en login:', error);
    res.status(500).json({ error: 'Error al iniciar sesión' });
  }
});

// Creación de cuentas internas (ADMIN u OPERADOR) solo por un ADMIN autenticado
authRouter.post('/users', authMiddleware, requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const { nombre, email, password, rol = 'OPERADOR', telefono } = req.body;

    if (!nombre || !email || !password) {
      return res.status(400).json({ error: 'Nombre, correo y contraseña son obligatorios' });
    }

    const rolUpper = String(rol).toUpperCase();
    if (!['ADMIN', 'OPERADOR'].includes(rolUpper)) {
      return res.status(400).json({ error: 'Rol inválido. Use ADMIN u OPERADOR' });
    }

    const emailNorm = String(email).trim().toLowerCase();
    const existing = await prisma.usuario.findUnique({ where: { email: emailNorm } });
    if (existing) {
      return res.status(400).json({ error: 'Ya existe un usuario con ese correo' });
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const usuario = await prisma.usuario.create({
      data: {
        nombre: String(nombre).trim(),
        email: emailNorm,
        password: hashedPassword,
        telefono: telefono ? String(telefono).trim() : null,
        rol: rolUpper,
      },
      select: {
        id: true,
        nombre: true,
        email: true,
        telefono: true,
        rol: true,
        creado_en: true,
      },
    });

    res.status(201).json({ user: usuario });
  } catch (error: any) {
    console.error('Error al crear usuario interno:', error);
    res.status(500).json({ error: error.message || 'Error al crear usuario' });
  }
});

// Obtener información del usuario autenticado
authRouter.get('/me', authMiddleware, async (req: AuthRequest, res: Response) => {
  try {
    if (!req.userId) {
      return res.status(401).json({ error: 'No autenticado' });
    }

    const usuario = await prisma.usuario.findUnique({
      where: { id: req.userId },
      select: {
        id: true,
        nombre: true,
        email: true,
        telefono: true,
        direccion: true,
        rol: true,
        creado_en: true,
      },
    });

    if (!usuario) {
      return res.status(404).json({ error: 'Usuario no encontrado' });
    }

    res.json({ user: usuario });
  } catch (error: any) {
    console.error('Error en /me:', error);
    res.status(500).json({ error: 'Error al obtener datos de usuario' });
  }
});

authRouter.post('/logout', (_req: Request, res: Response) => {
  res.clearCookie('token');
  res.json({ message: 'Logout exitoso' });
});
