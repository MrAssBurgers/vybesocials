import { describe, expect, it } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useAvatarSrc } from './avatar';

describe('useAvatarSrc', () => {
  it('turns a retired Supabase avatar link into a Firebase Storage link', () => {
    const { result } = renderHook(() => useAvatarSrc('https://eabvbtkxdbttjpdpbmuw.supabase.co/storage/v1/object/public/media/user-1/avatar.png'));
    expect(result.current).toContain('firebasestorage.googleapis.com');
    expect(result.current).toContain(encodeURIComponent('media/user-1/avatar.png'));
  });
  it('keeps local previews and ordinary links as they are', () => {
    expect(renderHook(() => useAvatarSrc('blob:https://vybehub.app/123')).result.current).toBe('blob:https://vybehub.app/123');
    expect(renderHook(() => useAvatarSrc('https://lh3.googleusercontent.com/a/photo.jpg')).result.current).toBe('https://lh3.googleusercontent.com/a/photo.jpg');
  });
  it('returns nothing for empty values', () => {
    expect(renderHook(() => useAvatarSrc(null)).result.current).toBeUndefined();
    expect(renderHook(() => useAvatarSrc('')).result.current).toBeUndefined();
  });
});
