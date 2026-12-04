// ANTLR 4.11 exposes its generated lexer dependencies through a single
// runtime object. The two LSP bundles need only this subset; parser/library
// builds and external ANTLR instances keep the ordinary package entry.
import "antlr4/src/antlr4/utils/stringHashCode.js";
import Lexer from "antlr4/src/antlr4/Lexer.js";
import InputStream from "antlr4/src/antlr4/InputStream.js";
import Token from "antlr4/src/antlr4/Token.js";
import PredictionContextCache from "antlr4/src/antlr4/atn/PredictionContextCache.js";
import ATNDeserializer from "antlr4/src/antlr4/atn/ATNDeserializer.js";
import LexerATNSimulator from "antlr4/src/antlr4/atn/LexerATNSimulator.js";
import DFA from "antlr4/src/antlr4/dfa/DFA.js";

export default {
  Lexer,
  InputStream,
  Token,
  PredictionContextCache,
  atn: { ATNDeserializer, LexerATNSimulator },
  dfa: { DFA },
};
