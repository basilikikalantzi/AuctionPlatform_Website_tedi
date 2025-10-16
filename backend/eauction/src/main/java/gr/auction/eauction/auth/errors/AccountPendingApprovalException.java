package gr.auction.eauction.auth.errors;

import org.springframework.security.authentication.BadCredentialsException;

public class AccountPendingApprovalException extends BadCredentialsException {
    public AccountPendingApprovalException() {
        super("account_pending_approval");
    }
}

