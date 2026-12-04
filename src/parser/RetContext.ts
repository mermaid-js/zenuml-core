import sequenceParser from "../generated-parser/sequenceParser";
import { augment, type RetContextAugmented } from "./ContextAugmentations";
import { resolveReturnTo, returnSignature } from "./messageSemantics";

const returnContexts = {
  prog: sequenceParser.ProgContext,
  message: sequenceParser.MessageContext,
  creation: sequenceParser.CreationContext,
};

augment<RetContextAugmented>(sequenceParser.RetContext, {
  Signature() {
    return returnSignature(this);
  },
  ReturnTo() {
    return resolveReturnTo(this, returnContexts);
  },
});
