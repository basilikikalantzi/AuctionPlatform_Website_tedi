package gr.auction.eauction.auth.errors;

public class AfmAlreadyUsedException extends RuntimeException {
    public AfmAlreadyUsedException() {
        super("afm_used");
    }
}
