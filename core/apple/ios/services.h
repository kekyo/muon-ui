// muon - The service owner is the current WKWebView document.
#pragma once
#import <Foundation/Foundation.h>

@interface MuonServices : NSObject
/** @param resources Application resources. @param databases Validated SQLite declarations from muon.json. */
- (instancetype)initWithResources:(NSString*)resources databases:(NSDictionary*)databases;
- (void)invoke:(NSString*)method json:(NSString*)json completion:(void (^)(id, NSString*))reply;
- (void)releasePage;
@end
