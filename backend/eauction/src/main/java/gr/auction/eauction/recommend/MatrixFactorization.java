package gr.auction.eauction.recommend;

import java.util.Collections;
import java.util.List;
import java.util.Random;
import java.util.concurrent.ThreadLocalRandom;

/**
 * Matrix Factorization using SGD. Supports confidence weights per interaction
 * and optional online user vector adaptation with negatives.
 *
 * Model: r̂(u,i) = mu + b_u + b_i + U[u]·V[i]
 *
 * - U: user latent vectors (numUsers × k)
 * - V: item latent vectors (numItems × k)
 * - b_u, b_i: user/item biases
 * - mu: global mean (from weighted mean of data)
 *
 * Updates per interaction with weight w:
 *   err = r - r̂
 *   U[u][f] += lr * ( w*err*V[i][f] - reg*U[u][f] )
 *   V[i][f] += lr * ( w*err*U[u][f] - reg*V[i][f] )
 *   b_u[u]  += lr * ( w*err - reg*b_u[u] )
 *   b_i[i]  += lr * ( w*err - reg*b_i[i] )
 */
// Main class for matrix factorization recommender
public class MatrixFactorization {

  // Number of latent dimensions
  private final int k;
  // Learning rate for SGD
  private final double lr;
  // L2 regularization strength
  private final double reg;
  // Number of training epochs
  private final int epochs;

  // For reproducible shuffling of training data
  private final Random shuffleRnd = new Random(42);

  // User and item latent vectors
  private double[][] U;
  private double[][] V;
  // User and item biases
  private double[] bu;
  private double[] bi;
  // Global mean rating
  private double mu;

  // Number of users and items
  private final int numUsers;
  private final int numItems;

  /**
   * Constructor for the matrix factorization model.
   * @param numUsers number of users (indices 0..numUsers-1)
   * @param numItems number of items (indices 0..numItems-1)
   * @param k        latent dimensions
   * @param lr       learning rate
   * @param reg      L2 regularization
   * @param epochs   number of training epochs
   */
  public MatrixFactorization(int numUsers, int numItems, int k, double lr, double reg, int epochs) {
    this.numUsers = numUsers;
    this.numItems = numItems;
    this.k = k;
    this.lr = lr;
    this.reg = reg;
    this.epochs = epochs;

  // Randomly initialize user/item vectors and biases
  this.U  = rand(numUsers, k);
  this.V  = rand(numItems, k);
  this.bu = new double[numUsers];
  this.bi = new double[numItems];
  this.mu = 0.0; // will be set in fit()
  }

  // Random initialization for latent vectors
  private static double[][] rand(int r, int c) {
    var rnd = ThreadLocalRandom.current();
    double[][] m = new double[r][c];
    for (int i = 0; i < r; i++) {
      for (int j = 0; j < c; j++) {
        m[i][j] = 0.1 * rnd.nextDouble(-1.0, 1.0);
      }
    }
    return m;
  }

  // Dot product of two vectors
  private static double dot(double[] a, double[] b) {
    double s = 0.0;
    for (int i = 0; i < a.length; i++) s += a[i] * b[i];
    return s;
  }

  // Train the model using SGD and confidence weights
  public void fit(List<Interaction> data) {
    if (data == null || data.isEmpty()) return;

  // Compute weighted global mean rating
    double wSum = 0.0, wrSum = 0.0;
    for (var x : data) {
      double w = safeWeight(x);
      wSum  += w;
      wrSum += w * x.rating();
    }
    this.mu = (wSum > 0.0) ? (wrSum / wSum) : 0.0;

    for (int e = 0; e < epochs; e++) {
      // Shuffle data for each epoch
      Collections.shuffle(data, shuffleRnd);

      for (var x : data) {
        final int u = x.userIdx();
        final int i = x.itemIdx();
        final double r = x.rating();
        final double w = safeWeight(x);

        // Prediction and error
        final double pred = mu + bu[u] + bi[i] + dot(U[u], V[i]);
        final double err  = r - pred;

        // Update biases
        bu[u] += lr * (w * err - reg * bu[u]);
        bi[i] += lr * (w * err - reg * bi[i]);

        // Update latent factors
        for (int f = 0; f < k; f++) {
          double uf = U[u][f];
          double vf = V[i][f];
          U[u][f] += lr * (w * err * vf - reg * uf);
          V[i][f] += lr * (w * err * uf - reg * vf);
        }
      }
    }
  }

  // Returns the weight for an interaction, defaults to 1.0 if missing
  private static double safeWeight(Interaction x) {
    try { return x.weight(); } catch (Throwable t) { return 1.0; }
  }

  // Predict rating for a user-item pair
  public double predict(int userIdx, int itemIdx) {
    return mu + bu[userIdx] + bi[itemIdx] + dot(U[userIdx], V[itemIdx]);
  }

  // Predict rating and clamp to [0, 5]
  public double predictClamped(int userIdx, int itemIdx) {
    double p = predict(userIdx, itemIdx);
    if (p < 0.0) return 0.0;
    if (p > 5.0) return 5.0;
    return p;
  }

  // Online adaptation: update only the user vector with positives and negatives
  public void adaptUserWithNegatives(
    int uIdx,
    int[] posItemIdx,   // recent positives (views/bids)
    int[] negItemIdx,   // sampled negatives (not interacted)
    double posWeight,   // e.g. 1.0..2.0
    double negWeight,   // e.g. 0.1..0.3
    int steps           // e.g. 10..25
  ) {
    if (uIdx < 0 || uIdx >= numUsers) return;
    Random rnd = new Random(42L + uIdx);

    for (int s = 0; s < steps; s++) {
      // Pick a positive item
      if (posItemIdx != null && posItemIdx.length > 0) {
        int i = posItemIdx[rnd.nextInt(posItemIdx.length)];
        if (i >= 0 && i < numItems) {
          double pred = predict(uIdx, i);
          double err = (1.0 - pred); // target=1
          // Update only U[u] (keep V, biases fixed)
          for (int kf = 0; kf < k; kf++) {
            double uk = U[uIdx][kf];
            double ik = V[i][kf];
            U[uIdx][kf] += lr * (posWeight * (err * ik) - reg * uk);
          }
          // Optionally update user bias
          bu[uIdx] += lr * (posWeight * err - reg * bu[uIdx]);
        }
      }
      // Pick a negative item
      if (negItemIdx != null && negItemIdx.length > 0) {
        int j = negItemIdx[rnd.nextInt(negItemIdx.length)];
        if (j >= 0 && j < numItems) {
          double pred = predict(uIdx, j);
          double err = (0.0 - pred); // target=0
          for (int kf = 0; kf < k; kf++) {
            double uk = U[uIdx][kf];
            double jk = V[j][kf];
            U[uIdx][kf] += lr * (negWeight * (err * jk) - reg * uk);
          }
          bu[uIdx] += lr * (negWeight * err - reg * bu[uIdx]);
        }
      }
    }
  }

  // Getters for model parameters
  public double[] userVector(int userIdx) { return U[userIdx]; }
  public double[] itemVector(int itemIdx) { return V[itemIdx]; }
  public double userBias(int userIdx) { return bu[userIdx]; }
  public double itemBias(int itemIdx) { return bi[itemIdx]; }
  public double globalMean() { return mu; }
}
