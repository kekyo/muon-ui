// muon - The service owner is the current WKWebView document.
#pragma once
#import <Foundation/Foundation.h>

@interface MuonServices : NSObject
- (instancetype)initWithResources:(NSString*)resources;
- (void)invoke:(NSString*)method json:(NSString*)json completion:(void (^)(id, NSString*))reply;
- (void)releasePage;
@end
