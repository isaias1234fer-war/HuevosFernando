import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';

const JWT_SECRET = process.env.JWT_SECRET || 's3cr3t-huevos-don-lucho-2024';

export interface AuthRequest extends Request {
  userId?: number;
  userRole?: string;
  userName?: string;
  userEmail?: string;
}

export function isAdminRole(role?: string): boolean {
  const r = (role || '').toUpperCase();
  return r === 'ADMIN';
}

export function isStaffRole(role?: string): boolean {
  const r = (role || '').toUpperCase();
  return r === 'ADMIN' || r === 'OPERADOR';
}

export function authMiddleware(req: AuthRequest, res: Response, next: NextFunction) {
  const token = req.cookies?.token || req.headers.authorization?.replace('Bearer ', '');

  if (!token) {
    return res.status(401).json({ error: 'No autenticado' });
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET) as {
      userId: number;
      role?: string;
      name?: string;
      email?: string;
    };
    req.userId = decoded.userId;
    req.userRole = decoded.role || 'cliente';
    req.userName = decoded.name;
    req.userEmail = decoded.email;
    next();
  } catch {
    return res.status(401).json({ error: 'Token inválido' });
  }
}

export function requireAdmin(req: AuthRequest, res: Response, next: NextFunction) {
  if (!isAdminRole(req.userRole)) {
    return res.status(403).json({ error: 'Acceso denegado: se requieren privilegios de ADMIN' });
  }
  next();
}

export function requireStaff(req: AuthRequest, res: Response, next: NextFunction) {
  if (!isStaffRole(req.userRole)) {
    return res.status(403).json({ error: 'Acceso denegado: requiere rol ADMIN u OPERADOR' });
  }
  next();
}
