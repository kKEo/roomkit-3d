import { describe, it, expect, afterEach } from 'vitest';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { objectKey, setStanding, standingOn, useStanding } from '../src/physics/standing.js';

afterEach(() => setStanding(null));

describe('standing', () => {
  it('names a placed object as the scene checks do', () => {
    expect(objectKey('plate-west', 0)).toBe('plate-west:0');
    expect(objectKey(null, 3)).toBe('decor:3');
    expect(objectKey('hall', null)).toBe(null);
  });

  it('remembers what the visitor stands on, and nothing for the floor', () => {
    expect(standingOn()).toBe(null);
    setStanding('plate-west:0');
    expect(standingOn()).toBe('plate-west:0');
    setStanding(undefined);
    expect(standingOn()).toBe(null);
  });

  it('tells an object whether it is the one stood on', () => {
    const On = ({ k }) => createElement('i', null, String(useStanding(k)));
    const read = k => renderToString(createElement(On, { k }));
    expect(read('plate-west:0')).toBe('<i>false</i>');
    setStanding('plate-west:0');
    expect(read('plate-west:0')).toBe('<i>true</i>');
    expect(read('plate-east:0')).toBe('<i>false</i>');
    expect(read(null)).toBe('<i>false</i>');
  });
});
