import { expect, test } from "vitest";
import { getStyle } from "./messageStyling";

test("message style accepts lower-case CSS keywords, not arbitrary CSS paints", () => {
  const styles = [
    "ivory",
    "rebeccapurple",
    "transparent",
    "Red",
    " red",
    "red\n",
    "rgb(255,0,0)",
    "#ff0000",
    "constructor",
    "italic",
    "bolder",
    "underline",
  ];
  expect(getStyle(styles)).toEqual({
    textStyle: {
      color: "rebeccapurple",
      fontStyle: "italic",
      fontWeight: "bolder",
      textDecoration: "underline",
    },
    classNames: [
      "transparent",
      "Red",
      " red",
      "red\n",
      "rgb(255,0,0)",
      "#ff0000",
      "constructor",
    ],
  });
});
