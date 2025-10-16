
package gr.auction.eauction.recommend;


// Represents a single user-item interaction with a rating and a weight.
// Weight is used for confidence, e.g. 1.0 + extra for views or bids.
public record Interaction(int userIdx, int itemIdx, double rating, double weight) {
  // Constructor for default weight (1.0)
  public Interaction(int u, int i, double r) { this(u,i,r,1.0); }
}
