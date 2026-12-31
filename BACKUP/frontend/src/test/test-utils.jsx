// Shared helpers for frontend tests. The API layer (src/api.js) is mocked
// per test file with vi.mock; auth is mocked the same way, using the
// mutable `mockAuth` object below (vitest mock factories may reference
// variables whose names start with "mock").
import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { vi } from 'vitest';

export const mockAuth = {
  user: null,
  setUser: vi.fn(),
  login: vi.fn(),
  logout: vi.fn(),
  loading: false,
};

export const authUser = {
  student: { id: 3, username: 'daneshjoo1', full_name: 'دانشجو یک', role: 'student', student_number: 'S001' },
  professor: { id: 2, username: 'ostad1', full_name: 'استاد یک', role: 'professor', teacher_code: 'T001' },
  guest: { id: 4, username: 'mehman1', full_name: 'مهمان یک', role: 'guest', student_number: 'G001' },
  admin: { id: 1, username: 'admin', full_name: 'مدیر سامانه', role: 'admin' },
};

export function setAuthUser(user) {
  mockAuth.user = user;
  mockAuth.login.mockClear();
  mockAuth.logout.mockClear();
  mockAuth.setUser.mockClear();
}

export function renderWithRouter(ui, { route = '/' } = {}) {
  return render(<MemoryRouter initialEntries={[route]}>{ui}</MemoryRouter>);
}

export function paged(results) {
  return { count: results.length, next: null, previous: null, results };
}
