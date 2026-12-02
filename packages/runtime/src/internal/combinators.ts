import { succeed } from "./constructors";
import { make } from "./core";
import type { AnyEffect, Effect } from "./core";

/** Sequences `f` after `self`, passing along its success value. */
export const flatMap =
  <A, B, E2, R2>(f: (a: A) => Effect<B, E2, R2>) =>
  <E, R>(self: Effect<A, E, R>) =>
    make<B, E | E2, R | R2>({ _tag: "FlatMap", self, f: f as (a: unknown) => AnyEffect });

/** Transforms the success value of `self` with `f`. */
export const map =
  <A, B>(f: (a: A) => B) =>
  <E, R>(self: Effect<A, E, R>) =>
    flatMap((a: A) => succeed(f(a)))(self);

/** Recovers from any failure of `self` with `f`. */
export const catchAll =
  <E, B, E2, R2>(f: (e: E) => Effect<B, E2, R2>) =>
  <A, R>(self: Effect<A, E, R>) =>
    make<A | B, E2, R | R2>({ _tag: "CatchAll", self, f: f as (e: unknown) => AnyEffect });
