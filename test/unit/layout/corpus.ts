/**
 * Diagrams for the layout size guard (layout-size.spec.ts).
 *
 * Every kind of text that can widen a diagram or run over a line appears here
 * with content longer than the space it normally gets, and next to a
 * neighbour it can push away or run into. The compare cases in
 * e2e/data/compare-cases.js use short labels, so a layout rule without an
 * upper limit hardly moves them.
 *
 * All diagrams are written for this test. Do not add customer diagrams.
 */
export const LAYOUT_CORPUS: Record<string, string> = {
  // --- Baseline shapes: no long text ---
  "short-async": `A->B: hello
B->C: process
C->A: done`,
  "short-nested-sync": `A.start() {
  B.load() {
    C.query() {
      return rows
    }
  }
}`,
  "short-self-calls": `A.start() {
  check()
  B.load() {
    parse()
  }
}`,
  "short-everything": `title Checkout
group Backend { Order Stock }
@Actor User
User->Order.create(cart) {
  // reserve first
  ok = Stock.reserve(cart) {
    lock()
  }
  if (ok) {
    return receipt
  } else {
    @return Order->User: sold out
  }
  == audit ==
  new Log()
}`,

  // --- Self-calls ---
  "self-sync-long": `A B
A.run() {
  recalculateOutstandingBalanceForEveryAccountInTheRegion()
}
A->B: next`,
  "self-sync-long-arguments": `A B
A.run() {
  recalculate(firstArgument, secondArgument, thirdArgument, fourthArgument, fifthArgument)
}
A->B: next`,
  "self-async-long": `A B
A->A: check that every item in the cart is still available and reserve it for ten minutes
A->B: next`,
  "self-async-very-long": `A B
A->A: read the configuration, merge it with the defaults, drop the keys that are no longer supported, write a warning for each of them, and keep the result in memory until the next reload is requested
A->B: next`,
  "self-assigned-long": `A B
A.run() {
  outstandingBalance = recalculateOutstandingBalanceForEveryAccount(region, currency)
}
A->B: next`,
  "self-nested-long": `A B
A.run() {
  prepareTheWorkingDirectoryForTheNextImport() {
    removeTemporaryFilesFromThePreviousImport() {
      B.notify()
    }
  }
}`,
  "self-in-fragment-long": `A B
A.run() {
  if (stale) {
    invalidateEveryCachedEntryThatBelongsToTheTenant()
  } else {
    loop (entries) {
      refreshTheExpiryTimestampOfTheCachedEntry()
    }
  }
  B.done()
}`,
  "self-last-participant-long": `A B
A->B: next
B->B: write the audit record and wait until at least two replicas have confirmed it`,
  "self-every-participant-long": `A B C D E F
A->A: collect the pending requests from the queue and sort them by age
B->B: load the customer profile and the preferences for each request
C->C: compare the stored totals with the totals in the request
D->D: apply the regional rounding rules before the tax is added
E->E: send the summary to everybody who asked for a daily report
A->F: finished`,
  "self-dense-long": `A B
A.run() {
  validateTheIncomingRequestAgainstTheSchema()
  loadTheTenantConfigurationFromTheStore()
  resolveEveryFeatureFlagForTheCurrentUser()
  calculateTheDiscountForTheWholeBasket()
  B.save()
}`,
  "self-long-wide-gap": `A B
A->B: this message already keeps the two participants far apart from each other
A->A: this label fits the space that is there`,
  "self-cjk-long": `A B
A->A: 检查购物车中的每一件商品是否仍有库存并为当前用户保留十分钟
A->B: 下一步`,
  "self-emoji-long": `A B
A->A: [rocket] ship the new version to every region and watch the dashboards for an hour
A->B: next`,

  // --- Messages, creations and returns ---
  "async-long": `A B C
A->B: please confirm that the shipment has left the warehouse and tell me when it arrives
B->C: ok`,
  "async-long-over-participants": `A B C D
A->D: this label is wider than the three gaps it crosses on the way to the other side
B->C: ok`,
  "async-back-long": `A B C
A->B: ask
C->A: the answer travels back over the lifeline in the middle and is long as well`,
  "sync-long": `A.run() {
  B.recalculateOutstandingBalanceForEveryAccount(region, currency, startDate, endDate)
  C.ok()
}`,
  "sync-nested-long": `A.placeOrderForTheWholeDepartment(order) {
  B.reserveEveryItemInTheOrder(items) {
    C.findTheClosestWarehouseWithStock(items) {
      D.lockTheShelfUntilTheOrderIsPacked(shelf)
    }
  }
}`,
  "creation-long": `A.run() {
  new Report(firstArgument, secondArgument, thirdArgument, fourthArgument)
  B.ok()
}`,
  "creation-repeated": `A.run() {
  new Job()
  B.work()
  new Job()
  C.work()
  new Job(retryCount, timeout)
}`,
  "return-long": `A.run() {
  B.load() {
    return everyAccountInTheRegionTogetherWithItsOutstandingBalance
  }
  C.ok()
}`,
  "assignment-long": `A.run() {
  everyAccountInTheRegionWithItsOutstandingBalance = B.load()
  C.ok()
}`,

  // --- Participants ---
  "participant-long-name": `RecalculateOutstandingBalanceService
B
RecalculateOutstandingBalanceService->B: ok`,
  "participant-alias-long": `A as "The service that recalculates the outstanding balance"
B
A->B: ok`,
  "participant-stereotype-long": `<<Long running background worker with a schedule>> A
B
A->B: ok`,
  "participant-many": `A B C D E F G H I J
A->B: 1
B->J: all the way
J->A: and back`,
  "group-title-long": `group "The services that belong to the billing department" { A B }
C
A->B: ok
B->C: ok`,

  // --- Fragments, dividers, comments, title ---
  "fragment-condition-long": `A.run() {
  if ("the order was placed before noon and every item in it is still in stock") {
    B.ship()
  } else if ("the customer agreed to wait for a second delivery next week") {
    B.split()
  } else {
    B.cancel()
  }
}`,
  "fragment-nested": `A.run() {
  if (a) {
    loop (b) {
      opt (c) {
        par {
          B.one()
          C.two()
        }
      }
    }
  }
}`,
  "fragment-try-catch": `A.run() {
  try {
    B.risky()
  } catch (TheRemoteServiceDidNotAnswerInTimeException e) {
    C.report()
  } finally {
    cleanUpTheConnectionPoolAfterTheFailure()
  }
}`,
  "fragment-sections-long-self": `A B
par {
  A->A: warm up the first cache with everything that was requested yesterday
  A->A: warm up the second cache with everything that was requested last week
}
A->B: ready`,
  "fragment-ref-long": `A B
A->B: ok
ref("The flow that recalculates the outstanding balance", A, B)`,
  "divider-long": `A->B: ok
== everything below this line happens on the following business day ==
B->A: ok`,
  "comment-long": `A B
// The warehouse confirms each shipment on its own, so expect several answers here
A->B: ok
A.run() {
  // This note starts at an activation bar and is wider than the whole diagram below it
  check()
}`,
  "comment-multi-line": `A B
// first line of the note
// second line of the note
// third line of the note
A->B: ok`,
  "title-long": `title The complete flow of an order from the first click to the delivery at the door
A->B: ok`,
};
