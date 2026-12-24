import type { CSSProperties } from "react";
import colorString from "color-string";

// The DSL only accepts lower-case opaque CSS colour names, not CSS paints.
const isColorName = (value: string) =>
  !/[^a-z]/.test(value) && colorString.get.rgb(value)?.[3] === 1;

export const fontStyles = ["italic", "oblique"];
export const fontWeights = ["bold", "bolder", "lighter"];
export const textDecorations = ["underline", "overline", "line-through"];

export const getStyle = (styles: string[]) => {
  const textStyle: CSSProperties = {};
  const classNames: string[] = [];
  styles.forEach((value) => {
    switch (true) {
      case isColorName(value):
        textStyle.color = value;
        break;
      case fontStyles.includes(value):
        textStyle.fontStyle = value;
        break;
      case fontWeights.includes(value):
        textStyle.fontWeight = value as any;
        break;
      case textDecorations.includes(value):
        textStyle.textDecoration = value;
        break;
      default:
        classNames.push(value);
    }
  });
  return { textStyle, classNames };
};
