/*
 * The element ids a problem in the Studio leads to (StudioProblems): a
 * widget's button on the canvas, a slide's row in the rail. The rebuilt
 * canvas and rail keep them.
 */

/** The canvas button of widget `id`. */
export function widgetTargetId(id: string): string {
  return `studio-widget-${id}`;
}

/** The rail row of slide `id`. */
export function slideTargetId(id: string): string {
  return `studio-slide-${id}`;
}
