declare module "cdt2d" {
  function triangulate(
    points: [number, number][],
    edges: [number, number][],
    options: { exterior: boolean },
  ): [number, number, number][];
  export = triangulate;
}
