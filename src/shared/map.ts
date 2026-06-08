export type RawRect = {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
};

export type RawOreRect = RawRect & {
  readonly amount: number;
};

export type RawMap = {
  readonly id: string;
  readonly name: string;
  readonly width: number;
  readonly height: number;
  readonly starts: readonly { readonly x: number; readonly y: number }[];
  readonly waterRects: readonly RawRect[];
  readonly cliffRects: readonly RawRect[];
  readonly oreRects: readonly RawOreRect[];
};
