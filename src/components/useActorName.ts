'use client';

import { useEffect, useState } from 'react';

const STORAGE_KEY = 'papertrail.actorName';

/** The staff member's typed name, remembered in localStorage and sent with every change. */
export function useActorName(): [string, (name: string) => void] {
  const [name, setName] = useState('');

  // localStorage only exists in the browser, so read it after the first render.
  useEffect(() => {
    setName(window.localStorage.getItem(STORAGE_KEY) ?? '');
  }, []);

  function update(next: string) {
    setName(next);
    window.localStorage.setItem(STORAGE_KEY, next);
  }

  return [name, update];
}
